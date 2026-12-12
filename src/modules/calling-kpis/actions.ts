'use server';
// Wallboard refresh: one round trip returns the whole floor (people, queues, leaderboard).
import { z } from 'zod';
import { action } from '@/lib/action';
import { floorToday, leaderboard, queueProgress } from './queries';
import type { FloorSnapshot } from './types';

export const fetchFloor = action({ module: 'calls', perm: 'view', input: z.object({}) }, async ({ tx, scope, session }): Promise<FloorSnapshot> => {
  const floor = await floorToday(tx, new Date(), scope === 'own' ? session.userId : undefined);
  const queues = await queueProgress(tx);
  return { floor, queues, board: leaderboard(floor), at: new Date().toISOString() };
});
