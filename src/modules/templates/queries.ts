import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { messageTemplates } from '@/db/schema';

export type TemplateRow = typeof messageTemplates.$inferSelect;

export interface TemplateDto {
  id: string;
  channel: 'whatsapp' | 'sms' | 'email';
  name: string;
  category: TemplateRow['category'];
  language: string;
  subject: string | null;
  body: string;
  footer: string | null;
  variables: { key: string; field: string; fallback: string }[];
  buttons: { kind: 'quick_reply' | 'url' | 'call'; label: string; value?: string }[];
  approval: TemplateRow['approval'];
  dltTemplateId: string | null;
  senderId: string | null;
  rejectionReason: string | null;
  updatedAt: string;
}

const OUR_CHANNELS = new Set(['whatsapp', 'sms', 'email']);

export function toDto(r: TemplateRow): TemplateDto {
  return {
    id: r.id,
    channel: r.channel as TemplateDto['channel'],
    name: r.name,
    category: r.category,
    language: r.language,
    subject: r.subject,
    body: r.body,
    footer: r.footer,
    variables: r.variables,
    buttons: r.buttons,
    approval: r.approval,
    dltTemplateId: r.dltTemplateId,
    senderId: r.senderId,
    rejectionReason: r.rejectionReason,
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listTemplates(tx: Tx, opts: { channel?: TemplateDto['channel']; approvedOnly?: boolean } = {}): Promise<TemplateDto[]> {
  const rows = await tx
    .select()
    .from(messageTemplates)
    .where(and(isNull(messageTemplates.deletedAt), opts.channel ? eq(messageTemplates.channel, opts.channel) : undefined, opts.approvedOnly ? eq(messageTemplates.approval, 'approved') : undefined))
    .orderBy(asc(messageTemplates.channel), asc(messageTemplates.name));
  return rows.filter((r) => OUR_CHANNELS.has(r.channel)).map(toDto);
}

export async function getTemplate(tx: Tx, id: string): Promise<TemplateRow | null> {
  const [r] = await tx.select().from(messageTemplates).where(and(eq(messageTemplates.id, id), isNull(messageTemplates.deletedAt))).limit(1);
  return r ?? null;
}

export async function templateByName(tx: Tx, channel: TemplateDto['channel'], name: string): Promise<TemplateRow | null> {
  const [r] = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.channel, channel), eq(messageTemplates.name, name), isNull(messageTemplates.deletedAt)))
    .limit(1);
  return r ?? null;
}
