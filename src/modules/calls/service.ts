// Pure call logic: status transitions from telephony events, masking and display helpers. Unit tested.
import type { EndReason, TelephonyEvent } from '@/integrations/telephony/types';

export type CallStatus = 'queued' | 'ringing' | 'in_progress' | 'completed' | 'missed' | 'no_answer' | 'busy' | 'failed' | 'cancelled';
export type CallDirection = 'inbound' | 'outbound';

export const TERMINAL_STATUSES: readonly CallStatus[] = ['completed', 'missed', 'no_answer', 'busy', 'failed', 'cancelled'];

export function isTerminal(s: CallStatus): boolean {
  return TERMINAL_STATUSES.includes(s);
}

/** True when the customer and agent actually spoke (stops the first-contact SLA clock). */
export function isConnected(s: { status: CallStatus; answeredAt?: Date | string | null; talkSeconds?: number | null }): boolean {
  return s.status === 'in_progress' || (s.status === 'completed' && !!s.answeredAt) || (s.talkSeconds ?? 0) > 0;
}

const END_STATUS: Record<EndReason, CallStatus> = {
  completed: 'completed',
  no_answer: 'no_answer',
  busy: 'busy',
  failed: 'failed',
  cancelled: 'cancelled',
};

/**
 * Next status for an event, or null when the event must be ignored (late or duplicate events after the
 * call ended, or a step backwards). recording.ready never changes the status.
 */
export function nextStatus(current: CallStatus, event: Pick<TelephonyEvent, 'type' | 'endReason' | 'direction'>, answered: boolean): CallStatus | null {
  if (event.type === 'recording.ready') return null;
  if (isTerminal(current)) return null;
  switch (event.type) {
    case 'call.ringing':
      return current === 'queued' ? 'ringing' : null;
    case 'call.answered':
      return current === 'queued' || current === 'ringing' ? 'in_progress' : null;
    case 'call.missed':
      return 'missed';
    case 'call.ended': {
      const reason = event.endReason ?? 'completed';
      // An inbound call that was never picked up is a missed call, whatever the provider calls it.
      if (event.direction === 'inbound' && !answered) return 'missed';
      if (reason === 'completed' && !answered) return 'no_answer';
      // The agent hanging up after talking is a normal, completed call.
      if (reason === 'cancelled' && answered) return 'completed';
      return END_STATUS[reason];
    }
    default:
      return null;
  }
}

export const STATUS_LABEL: Record<CallStatus, string> = {
  queued: 'Dialling',
  ringing: 'Ringing',
  in_progress: 'On call',
  completed: 'Completed',
  missed: 'Missed',
  no_answer: 'No answer',
  busy: 'Busy',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

/** Timeline outcome key (matches the manual call log outcomes where possible). */
export function outcomeFor(status: CallStatus): string {
  if (status === 'completed') return 'connected';
  return status;
}

export function callTitle(direction: CallDirection, status: CallStatus): string {
  if (direction === 'inbound') return status === 'missed' ? 'Missed call' : `Incoming call: ${STATUS_LABEL[status]}`;
  return `Outgoing call: ${status === 'completed' ? 'Connected' : STATUS_LABEL[status]}`;
}

/** "3m 05s" style duration. */
export function formatDuration(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
}

/** Last 10 digits, for matching numbers across formats. */
export function phoneDigits(phone: string | null | undefined): string {
  return (phone ?? '').replace(/\D/g, '').slice(-10);
}

/** TRAI: promotional calls must use a 140-series number. Accepts 140XXXXXXX with or without +91 / 0. */
export function is140Series(n: string | null | undefined): boolean {
  if (!n) return false;
  const d = n.replace(/\D/g, '');
  const national = d.startsWith('91') && d.length === 12 ? d.slice(2) : d.startsWith('0') ? d.slice(1) : d;
  return /^140\d{7}$/.test(national);
}

/** Whether the viewer may see full numbers on call records (caller role and masked field rules never do). */
export function canSeeRawNumber(fieldAccess: 'hidden' | 'masked' | 'read' | 'edit'): boolean {
  return fieldAccess === 'read' || fieldAccess === 'edit';
}

/** The internal recording route. Stable, session checked, never exposes provider URLs. */
export function recordingPath(callId: string): string {
  return `/api/calls/${callId}/recording`;
}
