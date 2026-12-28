// Blue ticks (and "typing...") for the customer.
import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { messages } from '@/db/schema';
import { isLiveMode, whatsappSender } from './connection';

/** Provider id of the customer's latest real message. Marking it read marks the earlier ones too. */
export async function lastRealInbound(tx: Tx, conversationId: string): Promise<string | null> {
  if (!isLiveMode()) return null;
  const [m] = await tx
    .select({ id: messages.providerMessageId })
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.direction, 'inbound'), eq(messages.provider, 'meta_cloud')))
    .orderBy(desc(messages.createdAt), desc(messages.id)) // WhatsApp times are whole seconds, so ties happen
    .limit(1);
  return m?.id ?? null;
}

/** Best effort: a missing tick is not worth an error. */
export async function showBlueTicks(orgId: string, providerMessageId: string, typing = false): Promise<void> {
  try {
    const wa = await withOrg({ orgId }, whatsappSender);
    await wa.markRead(orgId, providerMessageId, typing);
  } catch {
    // not connected
  }
}
