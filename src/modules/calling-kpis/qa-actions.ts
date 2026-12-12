'use server';
// Save a QA scorecard for a call. A rescore adds a new scorecard (history is kept; the latest one shows).
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { calls, qaScorecards } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { QA_CHECKLIST, scoreTotal } from './qa';

const input = z.object({
  callId: z.uuid(),
  scores: z
    .array(z.object({ criterion: z.string().min(1).max(80), score: z.number().int().min(0).max(100), max: z.number().int().min(1).max(100), note: z.string().trim().max(500).optional() }))
    .min(1)
    .max(30),
  comments: z.string().trim().max(2000).nullable().optional(),
});

export const saveScorecard = action(
  { module: 'calls', perm: 'approve', input, audit: { action: 'create', entityType: 'qa_scorecards' } },
  async ({ tx, session, input }) => {
    const [c] = await tx.select({ id: calls.id }).from(calls).where(eq(calls.id, input.callId)).limit(1);
    if (!c) throw new ActionError('Call not found');
    const known = new Map(QA_CHECKLIST.map((q) => [q.label, q.max]));
    const scores = input.scores.map((s) => ({ ...s, max: known.get(s.criterion) ?? s.max, score: Math.min(s.score, known.get(s.criterion) ?? s.max) }));
    const total = scoreTotal(scores);
    const [row] = await tx
      .insert(qaScorecards)
      .values({ organisationId: session.orgId, createdBy: session.userId, callId: input.callId, reviewerId: session.userId, scores, total, comments: input.comments ?? null })
      .returning({ id: qaScorecards.id, total: qaScorecards.total });
    return row!;
  },
);
