// Realtime adapter contract. Topic names follow architecture.md section 11.
// Default adapter: Postgres LISTEN/NOTIFY + Server-Sent Events (works on any Postgres).
// Optional: Supabase Realtime Broadcast (REALTIME_ADAPTER=supabase) when the Supabase stack is running.

export type Topic = `org:${string}` | `user:${string}` | `lead:${string}` | `owner:${string}` | `presence:${string}`;

export interface RealtimeEvent<T = unknown> {
  /** Monotonic per process: `${epochMs}-${seq}`. Used as the SSE id for Last-Event-ID replay. */
  id: string;
  topic: Topic;
  event: string;
  data: T;
  /** Server timestamp (ms) when published, for lag measurement. */
  ts: number;
  /** True when the payload was too large for NOTIFY and only `data.id` was kept. */
  truncated?: boolean;
}

export interface PresenceMember {
  connectionId: string;
  userId: string;
  name: string;
  avatarUrl?: string | null;
  joinedAt: number;
  meta?: Record<string, unknown>;
}

export interface RealtimeServerAdapter {
  readonly kind: 'sse' | 'supabase';
  publish<T>(topic: Topic, event: string, data: T): Promise<void>;
}

export interface PresenceStore {
  join(topic: Topic, member: PresenceMember): PresenceMember[];
  leave(topic: Topic, connectionId: string): PresenceMember[];
  list(topic: Topic): PresenceMember[];
}

/** Largest payload we put in a NOTIFY (Postgres hard limit is 8000 bytes). */
export const MAX_NOTIFY_BYTES = 7_500;

export function isTopic(s: string): s is Topic {
  return /^(org|user|lead|owner|presence):[\w:.\-]+$/.test(s);
}
