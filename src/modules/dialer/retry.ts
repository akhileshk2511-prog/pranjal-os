// Pure: what happens to a queue item after an outcome. Used by the outcome action and unit tests.
export type QueueItemStatus = 'pending' | 'in_progress' | 'done' | 'skipped' | 'dnd_blocked' | 'max_attempts';
export type DispositionCategory =
  | 'connected_positive'
  | 'connected_neutral'
  | 'connected_negative'
  | 'callback'
  | 'not_connected'
  | 'wrong_number'
  | 'dnd';

export interface RetryRules {
  maxAttempts: number;
  /** Minutes to wait before retrying, keyed by disposition key. */
  byDisposition: Record<string, number>;
}

export interface DispositionLike {
  key: string;
  category: DispositionCategory;
  endsQueueItem: boolean;
  retryAfterMinutes: number | null;
}

export interface NextAttempt {
  status: QueueItemStatus;
  nextAttemptAt: Date | null;
  /** Keep the item with the same caller (callbacks). */
  keepWithCaller: boolean;
  /** Whether the item counts as worked in progress bars (done, max attempts, dnd, wrong number). */
  finished: boolean;
}

const DEFAULT_NOT_CONNECTED_RETRY_MIN = 120;

export function nextAttempt(
  input: { attempts: number; disposition: DispositionLike; followUpAt?: Date | null },
  rules: RetryRules,
  now: Date,
): NextAttempt {
  const { disposition: d } = input;
  const attempts = input.attempts; // already includes the attempt just made
  if (d.category === 'dnd') return { status: 'dnd_blocked', nextAttemptAt: null, keepWithCaller: false, finished: true };
  if (d.category === 'wrong_number') return { status: 'done', nextAttemptAt: null, keepWithCaller: false, finished: true };
  if (d.category === 'callback') {
    const at = input.followUpAt ?? new Date(now.getTime() + (d.retryAfterMinutes ?? 60) * 60_000);
    // A scheduled callback leaves the session (counts as worked) but stays pending for the same caller.
    return { status: 'pending', nextAttemptAt: at, keepWithCaller: true, finished: true };
  }
  if (d.endsQueueItem) return { status: 'done', nextAttemptAt: null, keepWithCaller: false, finished: true };
  if (attempts >= rules.maxAttempts) return { status: 'max_attempts', nextAttemptAt: null, keepWithCaller: false, finished: true };
  const wait = rules.byDisposition[d.key] ?? d.retryAfterMinutes ?? DEFAULT_NOT_CONNECTED_RETRY_MIN;
  // Retry later: the item counts as worked for this pass so the session moves through the whole list.
  return { status: 'pending', nextAttemptAt: new Date(now.getTime() + wait * 60_000), keepWithCaller: false, finished: true };
}

/** Callback date shortcuts on the outcome form (B then 1..4). IST business hours. */
export type CallbackPreset = 'in_1h' | 'today_6pm' | 'tomorrow_11am' | 'next_week';

export function callbackAt(preset: CallbackPreset, now: Date): Date {
  const IST = 330 * 60_000;
  const local = new Date(now.getTime() + IST); // fields of this Date read as IST wall clock via getUTC*
  const at = (days: number, h: number, m = 0): Date => {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, h, m));
    return new Date(d.getTime() - IST);
  };
  switch (preset) {
    case 'in_1h':
      return new Date(now.getTime() + 60 * 60_000);
    case 'today_6pm': {
      const t = at(0, 18);
      return t.getTime() > now.getTime() ? t : at(1, 18);
    }
    case 'tomorrow_11am':
      return at(1, 11);
    case 'next_week': {
      const dow = local.getUTCDay(); // 0 Sunday
      const toMonday = ((8 - dow) % 7) || 7;
      return at(toMonday, 11);
    }
  }
}

export const CALLBACK_PRESETS: { key: CallbackPreset; label: string; hotkey: string }[] = [
  { key: 'in_1h', label: 'In 1 hour', hotkey: '1' },
  { key: 'today_6pm', label: 'Today 6 PM', hotkey: '2' },
  { key: 'tomorrow_11am', label: 'Tomorrow 11 AM', hotkey: '3' },
  { key: 'next_week', label: 'Next Monday 11 AM', hotkey: '4' },
];
