// Realtime contract for calls (client and server safe).
// Event `call.updated` on topics `user:{agentId}` and `lead:{leadId}` whenever a call changes status or gets a recording.
import type { CallDirection, CallStatus } from './service';

export const CALL_UPDATED_EVENT = 'call.updated';

export interface CallUpdate {
  callId: string;
  status: CallStatus;
  direction: CallDirection;
  leadId: string | null;
  queueItemId: string | null;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  talkSeconds: number | null;
  hasRecording: boolean;
}

/** What startCall returns. Never contains the customer's raw number. */
export interface StartedCall {
  callId: string;
  status: CallStatus;
  /** Masked customer number for display, e.g. "+91 9XXXX XX234". */
  maskedNumber: string;
  name: string;
  leadId: string | null;
  leadCode: string | null;
  queueItemId: string | null;
  provider: string;
}

/** Live state for the call screen / call pill (getCallState). */
export interface CallState extends CallUpdate {
  maskedNumber: string;
  name: string;
  leadCode: string | null;
  dispositionId: string | null;
  startedAt: string | null;
}

export interface DispositionOption {
  id: string;
  key: string;
  label: string;
  category: 'connected_positive' | 'connected_neutral' | 'connected_negative' | 'callback' | 'not_connected' | 'wrong_number' | 'dnd';
  hotkey: string | null;
  requiresFollowUp: boolean;
  endsQueueItem: boolean;
  retryAfterMinutes: number | null;
}
