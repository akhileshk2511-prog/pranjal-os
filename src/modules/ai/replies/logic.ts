// Reply drafts: the prompt, the schema and the offline answer. Pure, unit tested directly.
import { z } from 'zod';
import { draftReply } from '@/modules/messaging/ai-draft';

export const REPLY_PROMPT_VERSION = 'reply-draft.v1';

export const replySchema = z.object({
  text: z.string().min(2).max(1000),
  tone: z.enum(['warm', 'neutral', 'formal']),
});
export type ReplyDraft = z.infer<typeof replySchema>;

export interface ReplyContext {
  channel: string;
  contactFirstName: string | null;
  agentFirstName: string | null;
  /** Oldest first, at most the last 8 messages. */
  thread: { from: 'client' | 'agent'; text: string }[];
  requirement: string | null;
}

export const REPLY_SYSTEM =
  'You draft short replies for a Mumbai property agent to send on WhatsApp, SMS or email. Answer the last client message ' +
  'in at most three sentences, friendly and specific, plain English, no em dashes, no emojis. Never promise a price, ' +
  'discount, availability or legal outcome that is not in the conversation; offer to check instead. Never mention ' +
  'religion, community, diet, gender or marital status. Sign off with the agent first name if given.';

/** The text sent to the model. No phone numbers or emails. */
export function buildReplyPrompt(c: ReplyContext): string {
  const lines = [
    `Channel: ${c.channel}. Client: ${c.contactFirstName ?? 'unknown'}. Agent: ${c.agentFirstName ?? 'unknown'}.`,
    c.requirement ? `What the client wants: ${c.requirement}.` : 'Requirement not captured yet.',
    'Conversation, oldest first:',
    ...(c.thread.length ? c.thread.slice(-8).map((m) => `${m.from === 'client' ? 'Client' : 'Agent'}: ${m.text.slice(0, 500)}`) : ['(no messages yet)']),
  ];
  return lines.join('\n');
}

export function lastClientMessage(c: ReplyContext): string | null {
  for (let i = c.thread.length - 1; i >= 0; i--) if (c.thread[i]!.from === 'client') return c.thread[i]!.text;
  return null;
}

export function mockReply(c: ReplyContext): ReplyDraft {
  return { text: draftReply(lastClientMessage(c), { contactFirstName: c.contactFirstName, agentFirstName: c.agentFirstName }), tone: 'warm' };
}
