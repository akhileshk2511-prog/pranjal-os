// Server-side job helpers. Import from server actions, route handlers and the worker.
import type { SendOptions } from 'pg-boss';
import { getBoss } from './boss';
import type { QueueName, QueuePayloads } from './queues';

export type { QueueName, QueuePayloads, ToastPayload } from './queues';
export { QUEUE_NAMES, SCHEDULES } from './queues';

export interface EnqueueOptions {
  /** Run no earlier than this many seconds from now, or at this date. */
  startAfter?: number | Date;
  /**
   * Idempotency key. With pg-boss's standard queue policy it de-duplicates only inside a time slot,
   * so it is paired with singletonSeconds (default 1 hour) to suppress repeats of the same key.
   */
  singletonKey?: string;
  singletonSeconds?: number;
  priority?: number;
  retryLimit?: number;
  retryDelay?: number;
  retryBackoff?: boolean;
  expireInSeconds?: number;
}

/** Enqueue a typed job. Returns the job id, or null when a singletonKey de-duplicated it. */
export async function enqueue<Q extends QueueName>(
  name: Q,
  payload: QueuePayloads[Q],
  opts: EnqueueOptions = {},
): Promise<string | null> {
  const boss = await getBoss();
  const options: SendOptions = {
    retryLimit: opts.retryLimit ?? 3,
    retryDelay: opts.retryDelay ?? 5,
    retryBackoff: opts.retryBackoff ?? true,
  };
  if (opts.startAfter !== undefined) options.startAfter = opts.startAfter;
  if (opts.singletonKey) {
    options.singletonKey = opts.singletonKey;
    options.singletonSeconds = opts.singletonSeconds ?? 3600;
  }
  if (opts.priority !== undefined) options.priority = opts.priority;
  if (opts.expireInSeconds !== undefined) options.expireInSeconds = opts.expireInSeconds;
  return boss.send(name, payload as object, options);
}
