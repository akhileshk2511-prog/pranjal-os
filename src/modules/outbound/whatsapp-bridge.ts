// WhatsApp send used by shares and broadcasts, through the WhatsApp adapter (mock unless LIVE_MODE + keys).
// Delivery and read receipts come back through the adapter's webhook/mock events and update messages by provider id.
import 'server-only';
import type { Tx } from '@/db/client';
import { whatsappSender } from '@/modules/whatsapp/connection';

export interface WaSendInput {
  orgId: string;
  messageId: string;
  to: string;
  body: string;
  /** Approved template name, required outside the 24 hour customer service window. */
  templateName?: string | null;
  language?: string;
  /** Template body parameters in {{1}}, {{2}} order. */
  variables?: string[];
}

export interface WaSendResult {
  providerMessageId: string;
  status: 'queued' | 'sent' | 'failed';
  provider: string;
  error?: string;
}

export async function sendWhatsApp(tx: Tx, input: WaSendInput): Promise<WaSendResult> {
  const base = { orgId: input.orgId, messageId: input.messageId, to: input.to };
  let provider = 'meta_cloud';
  try {
    const wa = await whatsappSender(tx);
    provider = wa.key;
    const r = input.templateName
      ? await wa.sendTemplate({ ...base, templateName: input.templateName, language: input.language ?? 'en', variables: input.variables ?? [], renderedBody: input.body })
      : await wa.sendText({ ...base, body: input.body, previewUrl: true });
    return { providerMessageId: r.providerMessageId, status: r.status, provider };
  } catch (e) {
    return { providerMessageId: '', status: 'failed', provider, error: e instanceof Error ? e.message : 'WhatsApp send failed' };
  }
}
