import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { messages } from '@/db/schema';
import { llmMode } from '@/integrations/llm';
import { botSettings, isLiveMode, waAccount, waConfig, waConnection, webhookVerifyToken } from './connection';
import type { WhatsAppSettings } from './types';

export async function whatsappSettings(tx: Tx, orgId: string, canEdit: boolean): Promise<WhatsAppSettings> {
  const a = await waAccount(tx);
  const conn = await waConnection(tx);
  const c = waConfig(a);
  const [last] = await tx
    .select({ at: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.provider, 'meta_cloud'), eq(messages.direction, 'inbound')))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return {
    live: isLiveMode(),
    connected: !!conn,
    fromEnv: !!conn && !a,
    phoneNumberId: conn?.phoneNumberId ?? c.phoneNumberId ?? '',
    wabaId: conn?.wabaId ?? c.wabaId ?? '',
    displayPhone: c.displayPhone ?? null,
    verifiedName: c.verifiedName ?? null,
    quality: c.quality ?? null,
    messagingLimit: c.messagingLimit ?? null,
    checkedAt: c.checkedAt ?? null,
    error: a?.error ?? null,
    autoLead: c.autoLead ?? true,
    bot: botSettings(c),
    aiReady: !isLiveMode() || llmMode() === 'live',
    webhookPath: '/api/webhooks/whatsapp',
    verifyToken: canEdit ? webhookVerifyToken(orgId) : null,
    lastInboundAt: last?.at.toISOString() ?? null,
  };
}
