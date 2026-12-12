// Shared dialer types (client and server safe).
import type { DispositionDTO } from './dispositions';
import type { DialerMode } from './machine';

export interface QueueCard {
  id: string;
  name: string;
  mode: DialerMode | 'manual';
  status: string;
  listKind: 'enquired' | 'cold';
  total: number;
  done: number;
  dueNow: number;
  myCallbacks: number;
  dailyTarget: number | null;
}

export interface Interaction {
  id: string;
  type: string;
  title: string;
  body: string | null;
  occurredAt: string;
  actorName: string | null;
}

/** Everything the call screen shows for one queue item. The raw phone number never reaches the browser. */
export interface DialerLead {
  itemId: string;
  attempts: number;
  leadId: string | null;
  contactId: string | null;
  code: string | null;
  name: string;
  firstName: string;
  phoneMasked: string;
  stageId: string | null;
  stageName: string | null;
  pipelineId: string | null;
  version: number;
  temperature: 'hot' | 'warm' | 'cold' | null;
  intent: string | null;
  sourceName: string | null;
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  localities: string | null;
  microMarkets: string[];
  possession: string | null;
  furnishing: string[];
  nextFollowUpAt: string | null;
  lastDisposition: string | null;
  interactions: Interaction[];
}

export interface ClaimResult {
  item: DialerLead | null;
  total: number;
  done: number;
}

/** Mock telephony only: when the browser should expect each call event (compressed demo timing). */
export interface SimStep {
  afterMs: number;
  type: 'ringing' | 'answered' | 'ended';
  status?: 'completed' | 'no_answer' | 'busy' | 'failed' | 'cancelled';
  talkSeconds?: number;
}

export interface PlaceCallResult {
  callId: string;
  provider: string;
  simulated: SimStep[] | null;
}

/** Realtime event on `user:{id}` that a telephony processor publishes for live providers. */
export const CALL_STATE_EVENT = 'call.state';
export interface CallStateEvent {
  callId: string;
  status: 'ringing' | 'in_progress' | 'completed' | 'no_answer' | 'busy' | 'failed' | 'missed' | 'cancelled';
  talkSeconds?: number;
}

/** Realtime event on `org:{orgId}:calls` for the wallboard (a ping; the board refetches). */
export const FLOOR_EVENT = 'floor.update';
export interface FloorEvent {
  userId: string;
  state: 'dialing' | 'ringing' | 'in_call' | 'wrap_up' | 'idle';
  queueId?: string | null;
}

export interface SessionSetup {
  queue: { id: string; name: string; mode: DialerMode; listKind: 'enquired' | 'cold'; callingHoursOk: boolean };
  dispositions: DispositionDTO[];
  script: { name: string; version: number; sections: { title: string; body: string }[]; objections: { trigger: string; reply: string }[]; quickFields: string[] } | null;
  callerFirstName: string;
  orgName: string;
  total: number;
  done: number;
}
