// Files to and from WhatsApp. Inbound: fetched from Meta into private storage (Meta's link lasts five minutes).
// Outbound: read from private storage and made into something WhatsApp accepts, then uploaded by the adapter.
import 'server-only';
import { and, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { withOrg } from '@/db/client';
import { messages } from '@/db/schema';
import { downloadMedia } from '@/integrations/whatsapp/meta-admin';
import type { WaMediaKind } from '@/integrations/whatsapp/types';
import { storage } from '@/integrations/storage';
import { enqueue } from '@/lib/jobs';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { waConnectionFor } from './connection';

const MB = 1024 * 1024;

/** File types we store under their own extension. Anything else becomes .bin, so it is only ever downloaded, never opened as a page. */
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/3gpp': '3gp',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr',
  'application/pdf': 'pdf', 'text/plain': 'txt',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};

export const extensionFor = (mime: string): string => EXT[mime] ?? 'bin';

const cleanMime = (m: string | undefined): string => (m ?? 'application/octet-stream').split(';')[0]!.trim().toLowerCase();

export interface OutgoingFile {
  data: Buffer;
  mime: string;
  kind: WaMediaKind;
  filename: string;
}

const AUDIO = new Set(['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr']);
const VIDEO = new Set(['video/mp4', 'video/3gpp']);

/** Fit a file to WhatsApp's rules: photos as JPEG or PNG up to 5 MB, audio and video up to 16 MB, the rest as documents. */
export async function toWhatsAppFile(data: Buffer, mimeIn: string | undefined, filename = 'file'): Promise<OutgoingFile> {
  const mime = cleanMime(mimeIn);
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') {
    if ((mime === 'image/jpeg' || mime === 'image/png') && data.length <= 5 * MB) return { data, mime, kind: 'image', filename };
    let jpeg: Buffer;
    try {
      jpeg = await sharp(data).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      throw new Error('This photo cannot be read. Save it as JPEG or PNG and try again.');
    }
    return { data: jpeg, mime: 'image/jpeg', kind: 'image', filename: filename.replace(/\.\w+$/, '') + '.jpg' };
  }
  const kind: WaMediaKind = AUDIO.has(mime) ? 'audio' : VIDEO.has(mime) ? 'video' : 'document';
  if (kind !== 'document' && data.length > 16 * MB) throw new Error('WhatsApp takes audio and video up to 16 MB');
  return { data, mime, kind, filename };
}

export async function fileForWhatsApp(key: string, mime: string | undefined, filename: string | undefined): Promise<OutgoingFile> {
  const f = await storage().get('private-docs', key);
  if (!f) throw new Error('The attachment is no longer in storage. Attach it again.');
  return toWhatsAppFile(f.body, mime ?? f.contentType, filename);
}

const MAX_ATTEMPTS = 5;

/** Fetch one inbound file and show it in the open chat. Retries itself, then marks the file as not available. */
export async function fetchInboundMedia(job: QueuePayloads['whatsapp.media']): Promise<'stored' | 'retry' | 'failed' | 'skipped'> {
  const { orgId, messageId } = job;
  const [m] = await withOrg({ orgId }, (tx) => tx.select({ media: messages.media }).from(messages).where(eq(messages.id, messageId)).limit(1));
  const item = m?.media[0];
  if (!item?.waMediaId || item.mediaId) return 'skipped';
  let next: typeof item;
  let outcome: 'stored' | 'failed' = 'stored';
  try {
    const conn = await waConnectionFor(orgId);
    if (!conn) throw new Error('WhatsApp is not connected');
    const f = await downloadMedia(conn.token, item.waMediaId);
    const key = `inbox/${orgId}/wa/${messageId}.${extensionFor(f.mime)}`;
    await storage().put('private-docs', key, f.data, { contentType: f.mime });
    next = { ...item, mediaId: key, mime: f.mime, failed: false };
  } catch (e) {
    const attempt = (job.attempt ?? 0) + 1;
    if (attempt < MAX_ATTEMPTS) {
      await enqueue('whatsapp.media', { orgId, messageId, attempt }, { startAfter: 5 * 4 ** (attempt - 1), retryLimit: 0 });
      return 'retry';
    }
    console.error('[whatsapp] file could not be fetched', e instanceof Error ? e.message : e);
    next = { ...item, failed: true };
    outcome = 'failed';
  }
  await withOrg({ orgId }, (tx) => tx.update(messages).set({ media: [next] }).where(and(eq(messages.id, messageId), eq(messages.direction, 'inbound'))));
  const { publishMessage } = await import('@/modules/messaging/service');
  await publishMessage(orgId, messageId);
  return outcome;
}
