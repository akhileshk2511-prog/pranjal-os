'use server';
import { z } from 'zod';
import { action } from '@/lib/action';
import { makeBriefingTx } from './service';

/** Makes today's briefing now (the morning job does the same for everyone). */
export const makeMyBriefing = action({ module: 'leads', perm: 'view', input: z.object({}) }, async ({ tx, session }) => {
  const b = await makeBriefingTx(tx, session);
  return { id: b.id };
});
