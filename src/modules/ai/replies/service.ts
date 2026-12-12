// Reply draft for an inbox conversation, stored as an ai_outputs draft. The agent edits and sends it as usual.
import 'server-only';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { conversations, messages } from '@/db/schema';
import { assertAiQuota, json, recordAiOutput } from '@/integrations/llm';
import { checkFairHousing } from '@/lib/fair-housing';
import { buildReplyPrompt, mockReply, REPLY_PROMPT_VERSION, REPLY_SYSTEM, replySchema, type ReplyContext, type ReplyDraft } from './logic';

export async function generateReplyDraft(
  tx: Tx,
  o: { orgId: string; userId: string; conversationId: string; contactFirstName: string | null; agentFirstName: string | null; requirement?: string | null; now?: Date },
): Promise<{ id: string; draft: ReplyDraft; provider: string }> {
  const [conv] = await tx.select({ channel: conversations.channel, leadId: conversations.leadId }).from(conversations).where(eq(conversations.id, o.conversationId)).limit(1);
  if (!conv) throw new Error('Conversation not found');
  const rows = await tx
    .select({ direction: messages.direction, body: messages.body })
    .from(messages)
    .where(and(eq(messages.conversationId, o.conversationId), isNull(messages.deletedAt)))
    .orderBy(desc(messages.createdAt))
    .limit(8);
  const ctx: ReplyContext = {
    channel: conv.channel,
    contactFirstName: o.contactFirstName,
    agentFirstName: o.agentFirstName,
    requirement: o.requirement ?? null,
    thread: rows
      .reverse()
      .filter((m) => !!m.body)
      .map((m) => ({ from: m.direction === 'inbound' ? ('client' as const) : ('agent' as const), text: m.body! })),
  };
  await assertAiQuota(tx, o.orgId, o.now);
  const r = await json(
    { task: 'reply_draft', promptVersion: REPLY_PROMPT_VERSION, system: REPLY_SYSTEM, prompt: buildReplyPrompt(ctx), maxTokens: 600, effort: 'low' },
    { schema: replySchema, mock: () => mockReply(ctx) },
  );
  // Never hand the agent a draft that would fail the fair-housing rules.
  const draft = checkFairHousing(r.data.text).length ? mockReply(ctx) : r.data;
  const id = await recordAiOutput(tx, {
    orgId: o.orgId,
    userId: o.userId,
    kind: 'reply_draft',
    subjectType: conv.leadId ? 'lead' : null,
    subjectId: conv.leadId,
    usage: r,
    output: { ...draft, conversationId: o.conversationId },
    inputRefs: [{ table: 'messages', id: o.conversationId, fields: ['direction', 'body'] }],
  });
  return { id, draft, provider: r.provider };
}
