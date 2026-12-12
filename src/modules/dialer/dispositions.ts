// Default dispositions for the calling floor (pure). Seeded per org on first use if none exist; editable later.
// Hotkeys 1 to 9 match the outcome form. Retry minutes apply when the item stays in the queue.
import type { DispositionCategory } from './retry';

export interface DispositionDef {
  key: string;
  label: string;
  category: DispositionCategory;
  hotkey: string;
  requiresFollowUp: boolean;
  endsQueueItem: boolean;
  retryAfterMinutes: number | null;
}

export const DEFAULT_DISPOSITIONS: DispositionDef[] = [
  { key: 'interested', label: 'Interested', category: 'connected_positive', hotkey: '1', requiresFollowUp: true, endsQueueItem: true, retryAfterMinutes: null },
  { key: 'visit_booked', label: 'Site visit booked', category: 'connected_positive', hotkey: '2', requiresFollowUp: false, endsQueueItem: true, retryAfterMinutes: null },
  { key: 'callback', label: 'Call back later', category: 'callback', hotkey: '3', requiresFollowUp: true, endsQueueItem: false, retryAfterMinutes: 60 },
  { key: 'not_interested', label: 'Not interested', category: 'connected_negative', hotkey: '4', requiresFollowUp: false, endsQueueItem: true, retryAfterMinutes: null },
  { key: 'no_answer', label: 'No answer', category: 'not_connected', hotkey: '5', requiresFollowUp: false, endsQueueItem: false, retryAfterMinutes: 120 },
  { key: 'busy', label: 'Busy', category: 'not_connected', hotkey: '6', requiresFollowUp: false, endsQueueItem: false, retryAfterMinutes: 60 },
  { key: 'switched_off', label: 'Switched off or unreachable', category: 'not_connected', hotkey: '7', requiresFollowUp: false, endsQueueItem: false, retryAfterMinutes: 240 },
  { key: 'wrong_number', label: 'Wrong number', category: 'wrong_number', hotkey: '8', requiresFollowUp: false, endsQueueItem: true, retryAfterMinutes: null },
  { key: 'dnd', label: 'Do not call', category: 'dnd', hotkey: '9', requiresFollowUp: false, endsQueueItem: true, retryAfterMinutes: null },
];

export interface DispositionDTO extends DispositionDef {
  id: string;
}

/** The disposition to preselect when a call ends: answered calls get none, the rest map to their reason. */
export function defaultDispositionKey(end: 'completed' | 'no_answer' | 'busy' | 'failed' | 'missed' | 'cancelled', answered: boolean): string | null {
  if (answered || end === 'completed') return null;
  if (end === 'busy') return 'busy';
  if (end === 'failed') return 'switched_off';
  return 'no_answer';
}

/** Whether a disposition counts as a conversation (used for connect stats and the timeline). */
export function isConnectedCategory(c: DispositionCategory): boolean {
  return c === 'connected_positive' || c === 'connected_neutral' || c === 'connected_negative' || c === 'callback';
}
