// Client-safe shapes for the wallboard and the caller's targets card.
import type { CallerToday, QueueProgress } from './queries';
import type { CallerKpis } from './service';

export type { CallerToday, QueueProgress };

export type LeaderRow = CallerKpis & { rank: number; name: string; avatarUrl: string | null; streak: number };

export interface FloorSnapshot {
  floor: CallerToday[];
  queues: QueueProgress[];
  board: LeaderRow[];
  at: string;
}
