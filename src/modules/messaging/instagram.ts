// Instagram DM keyword triggers (mock). A DM containing a keyword gets an instant auto reply, the way
// "comment PRICE and we will DM you" flows work. Real Instagram Messaging API wiring arrives with the Meta
// app review; until then DMs only enter through the simulator. Pure matcher + a tx helper.
import 'server-only';
import type { Tx } from '@/db/client';
import { ingestInbound, sendOutbound, type InboundResult, type OutboundResult } from './service';

export interface KeywordRule {
  keyword: string;
  reply: string;
}

export const DEFAULT_IG_RULES: KeywordRule[] = [
  { keyword: 'price', reply: 'Thanks for asking. Share your budget and preferred area and an agent will send matching homes with prices.' },
  { keyword: 'rent', reply: 'Looking to rent? Tell us the area, BHK and move-in month and we will shortlist homes for you.' },
  { keyword: 'buy', reply: 'Looking to buy? Share your budget and area and we will call you with options.' },
  { keyword: 'visit', reply: 'Happy to arrange a visit. Which day and time suit you?' },
];

/** First rule whose keyword appears as a whole word (case-insensitive). */
export function matchKeyword(text: string, rules: KeywordRule[] = DEFAULT_IG_RULES): KeywordRule | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  return rules.find((r) => t.includes(` ${r.keyword.toLowerCase()} `)) ?? null;
}

export async function receiveInstagramDm(
  tx: Tx,
  o: { orgId: string; handle: string; text: string; name?: string },
): Promise<{ inbound: InboundResult | null; autoReply: OutboundResult | null }> {
  const inbound = await ingestInbound(tx, {
    orgId: o.orgId,
    channel: 'instagram_dm',
    address: o.handle,
    name: o.name ?? `@${o.handle.replace(/^@/, '')}`,
    text: o.text,
    provider: 'mock',
    providerMessageId: `mock.ig.${crypto.randomUUID()}`,
  });
  if (!inbound) return { inbound, autoReply: null };
  const rule = matchKeyword(o.text);
  if (!rule) return { inbound, autoReply: null };
  const autoReply = await sendOutbound(tx, { orgId: o.orgId, userId: null, fullName: 'Auto reply' }, inbound.conversation.id, { kind: 'text', body: rule.reply });
  return { inbound, autoReply };
}
