// Pure dialer state machine shared by preview and power modes. No IO: the call screen dispatches events
// and reacts to `phase` (effects such as "claim next item" or "start call" live in the component).
//
// Preview: loading -> previewing -(CALL)-> dialing -> ringing -> in_call -(HANGUP)-> outcome -(OUTCOME_SAVED)-> loading
// Power:   same, but after OUTCOME_SAVED it waits `wrapUpSeconds` in wrap_up, then loads and dials automatically.
// Not answered: HANGUP with a not-connected status still opens the outcome form (prefilled "No answer").

export type DialerMode = 'preview' | 'power';

export type DialerPhase =
  | 'idle' // session not started
  | 'loading' // claiming the next queue item
  | 'previewing' // item shown, waiting for Call or Skip (preview mode, or power when paused before dialing)
  | 'dialing' // start-call request in flight
  | 'ringing'
  | 'in_call'
  | 'outcome' // call ended, outcome form open
  | 'wrap_up' // power mode countdown before the next dial
  | 'paused'
  | 'done'; // queue exhausted

export type CallEndStatus = 'completed' | 'no_answer' | 'busy' | 'failed' | 'missed' | 'cancelled';

export interface DialerItem {
  itemId: string;
  leadId: string | null;
  contactId: string | null;
  name: string;
  attempts: number;
}

export interface DialerStats {
  total: number;
  done: number;
  dials: number;
  connects: number;
  talkSeconds: number;
}

export interface DialerState {
  mode: DialerMode;
  phase: DialerPhase;
  item: DialerItem | null;
  callId: string | null;
  answered: boolean;
  lastEnd: CallEndStatus | null;
  talkSeconds: number;
  wrapUpSeconds: number;
  wrapRemaining: number;
  /** Phase to return to on RESUME. */
  pausedFrom: DialerPhase | null;
  /** Power mode: dial automatically once the next item loads. */
  autoDial: boolean;
  stats: DialerStats;
  error: string | null;
}

export type DialerEvent =
  | { type: 'START'; mode: DialerMode; wrapUpSeconds?: number; total: number; done: number }
  | { type: 'LOADED'; item: DialerItem | null; total?: number; done?: number }
  | { type: 'CALL' }
  | { type: 'DIAL_STARTED'; callId: string }
  | { type: 'DIAL_FAILED'; error: string }
  | { type: 'RINGING' }
  | { type: 'ANSWERED' }
  | { type: 'HANGUP'; status: CallEndStatus; talkSeconds?: number }
  | { type: 'END_CALL' } // user pressed hang up; server confirms with HANGUP
  | { type: 'OUTCOME_SAVED'; ended: boolean }
  | { type: 'SKIP' }
  | { type: 'NEXT' }
  | { type: 'TICK' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'SET_MODE'; mode: DialerMode }
  | { type: 'STOP' };

const emptyStats: DialerStats = { total: 0, done: 0, dials: 0, connects: 0, talkSeconds: 0 };

export function initialDialerState(mode: DialerMode = 'preview', wrapUpSeconds = 5): DialerState {
  return {
    mode,
    phase: 'idle',
    item: null,
    callId: null,
    answered: false,
    lastEnd: null,
    talkSeconds: 0,
    wrapUpSeconds,
    wrapRemaining: 0,
    pausedFrom: null,
    autoDial: false,
    stats: { ...emptyStats },
    error: null,
  };
}

/** Phases where a live call exists; pausing then only takes effect after the call. */
const LIVE: DialerPhase[] = ['dialing', 'ringing', 'in_call'];

export function isLive(s: DialerState): boolean {
  return LIVE.includes(s.phase);
}

export function dialerReducer(s: DialerState, e: DialerEvent): DialerState {
  switch (e.type) {
    case 'START':
      return {
        ...initialDialerState(e.mode, e.wrapUpSeconds ?? s.wrapUpSeconds),
        phase: 'loading',
        autoDial: e.mode === 'power',
        stats: { ...emptyStats, total: e.total, done: e.done },
      };
    case 'LOADED': {
      const stats = { ...s.stats, total: e.total ?? s.stats.total, done: e.done ?? s.stats.done };
      if (s.phase !== 'loading') return { ...s, stats };
      if (!e.item) return { ...s, phase: 'done', item: null, callId: null, stats };
      const base = { ...s, item: e.item, callId: null, answered: false, lastEnd: null, talkSeconds: 0, error: null, stats };
      // Power mode dials straight away; preview waits for the caller.
      return s.mode === 'power' && s.autoDial ? { ...base, phase: 'dialing', stats: { ...stats, dials: stats.dials + 1 } } : { ...base, phase: 'previewing' };
    }
    case 'CALL':
      if (s.phase !== 'previewing' || !s.item) return s;
      return { ...s, phase: 'dialing', error: null, stats: { ...s.stats, dials: s.stats.dials + 1 } };
    case 'DIAL_STARTED':
      return s.phase === 'dialing' ? { ...s, callId: e.callId, phase: 'ringing' } : s;
    case 'DIAL_FAILED':
      // Back to the preview so the caller can retry or skip; never stuck.
      return s.phase === 'dialing' || s.phase === 'ringing'
        ? { ...s, phase: 'previewing', callId: null, error: e.error, stats: { ...s.stats, dials: Math.max(0, s.stats.dials - 1) } }
        : s;
    case 'RINGING':
      return s.phase === 'dialing' ? { ...s, phase: 'ringing' } : s;
    case 'ANSWERED':
      if (s.phase !== 'ringing' && s.phase !== 'dialing') return s;
      return { ...s, phase: 'in_call', answered: true, stats: { ...s.stats, connects: s.stats.connects + 1 } };
    case 'END_CALL':
      return s; // optimistic UI shows "Ending"; the HANGUP event moves the machine
    case 'HANGUP': {
      if (!LIVE.includes(s.phase)) return s;
      const talk = e.status === 'completed' ? Math.max(0, e.talkSeconds ?? 0) : 0;
      return {
        ...s,
        phase: 'outcome',
        lastEnd: e.status,
        talkSeconds: talk,
        stats: { ...s.stats, talkSeconds: s.stats.talkSeconds + talk },
      };
    }
    case 'OUTCOME_SAVED': {
      if (s.phase !== 'outcome') return s;
      const stats = e.ended ? { ...s.stats, done: Math.min(s.stats.total, s.stats.done + 1) } : s.stats;
      if (s.pausedFrom) return { ...s, phase: 'paused', pausedFrom: 'loading', stats, item: null, callId: null };
      // Power mode: count down the wrap-up, or go straight to the next lead when wrap-up is 0.
      if (s.mode === 'power' && s.wrapUpSeconds > 0) return { ...s, phase: 'wrap_up', wrapRemaining: s.wrapUpSeconds, stats };
      return { ...s, phase: 'loading', item: null, callId: null, stats };
    }
    case 'TICK':
      if (s.phase !== 'wrap_up') return s;
      if (s.wrapRemaining <= 1) return { ...s, phase: 'loading', wrapRemaining: 0, item: null, callId: null };
      return { ...s, wrapRemaining: s.wrapRemaining - 1 };
    case 'NEXT':
      // Skip the wrap-up countdown, or move on from the outcome-less preview.
      if (s.phase === 'wrap_up') return { ...s, phase: 'loading', wrapRemaining: 0, item: null, callId: null };
      return s;
    case 'SKIP':
      if (s.phase !== 'previewing') return s;
      return { ...s, phase: 'loading', item: null, callId: null };
    case 'PAUSE':
      if (s.phase === 'paused' || s.phase === 'idle' || s.phase === 'done') return s;
      // During a live call or the outcome form, remember to pause once it is finished.
      if (LIVE.includes(s.phase) || s.phase === 'outcome') return { ...s, pausedFrom: s.phase };
      return { ...s, phase: 'paused', pausedFrom: s.phase === 'wrap_up' ? 'loading' : s.phase };
    case 'RESUME': {
      if (s.phase !== 'paused') return { ...s, pausedFrom: null };
      const back = s.pausedFrom ?? 'loading';
      // Resuming a power session that paused on a preview should dial that item.
      return { ...s, phase: back === 'previewing' || back === 'loading' ? back : 'loading', pausedFrom: null };
    }
    case 'SET_MODE':
      return { ...s, mode: e.mode, autoDial: e.mode === 'power' };
    case 'STOP':
      return { ...initialDialerState(s.mode, s.wrapUpSeconds), stats: s.stats };
    default:
      return s;
  }
}

/** Progress label in the Lofty style: "8/37". */
export function progressLabel(stats: DialerStats): string {
  return `${stats.done}/${stats.total}`;
}

export function connectRate(stats: DialerStats): number {
  return stats.dials === 0 ? 0 : Math.round((stats.connects / stats.dials) * 100);
}
