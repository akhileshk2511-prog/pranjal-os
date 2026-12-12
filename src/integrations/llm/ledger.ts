// Storage and quota for AI outputs. Every feature writes one ai_outputs row per answer, with the prompt version,
// provider, model and token counts, so the UI can show it as a draft and admins can see usage.
import 'server-only';
import { and, count, eq, gte } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { aiOutputs } from '@/db/schema';
import { LlmError, type LlmUsage } from './types';

type Kind = (typeof aiOutputs.$inferInsert)['kind'];
type Subject = NonNullable<(typeof aiOutputs.$inferInsert)['subjectType']>;

/** AI answers per organisation per rolling hour. Override with AI_HOURLY_LIMIT. */
export const AI_HOURLY_LIMIT = (): number => {
  const n = Number(process.env.AI_HOURLY_LIMIT);
  return Number.isFinite(n) && n > 0 ? n : 300;
};

/** Throws a rate_limited LlmError when the organisation used up its hourly AI answers. */
export async function assertAiQuota(tx: Tx, orgId: string, now = new Date()): Promise<void> {
  const since = new Date(now.getTime() - 60 * 60 * 1000);
  const [r] = await tx.select({ n: count() }).from(aiOutputs).where(and(eq(aiOutputs.organisationId, orgId), gte(aiOutputs.createdAt, since)));
  if ((r?.n ?? 0) >= AI_HOURLY_LIMIT()) throw new LlmError('Your team has used this hour of AI answers. Try again in a little while.', 'rate_limited');
}

export interface RecordInput {
  orgId: string;
  userId: string | null;
  kind: Kind;
  subjectType: Subject | null;
  subjectId: string | null;
  usage: LlmUsage;
  output: Record<string, unknown>;
  inputRefs?: { table: string; id: string; fields: string[] }[];
  status?: 'draft' | 'auto_applied';
}

/** Inserts the output as a draft and returns its id. The prompt version is kept inside output._meta. */
export async function recordAiOutput(tx: Tx, r: RecordInput): Promise<string> {
  const [row] = await tx
    .insert(aiOutputs)
    .values({
      organisationId: r.orgId,
      createdBy: r.userId,
      kind: r.kind,
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      provider: r.usage.provider,
      model: r.usage.model,
      inputRefs: r.inputRefs ?? [],
      output: { ...r.output, _meta: { promptVersion: r.usage.promptVersion } },
      status: r.status ?? 'draft',
      tokensIn: r.usage.tokensIn,
      tokensOut: r.usage.tokensOut,
      latencyMs: r.usage.latencyMs,
    })
    .returning({ id: aiOutputs.id });
  return row!.id;
}
