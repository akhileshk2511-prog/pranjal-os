'use client';
// Client store for the one live call a user can have. CallButton and the leads list start calls through
// launchCall(); <CallDock/> renders the live pill and the outcome form from this store.
import * as React from 'react';
import { toast } from 'sonner';
import { startCall } from '../actions';
import type { CallUpdate, StartedCall } from '../events';
import type { CallStatus } from '../service';

export interface LiveCall extends StartedCall {
  status: CallStatus;
  startedAt: number;
  answeredAt: number | null;
  endedAt: number | null;
  talkSeconds: number | null;
  hasRecording: boolean;
  /** Outcome form state: open once the call ends. */
  outcomeOpen: boolean;
  outcomeSaved: boolean;
}

let state: LiveCall | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getLiveCall(): LiveCall | null {
  return state;
}

export function setLiveCall(next: LiveCall | null | ((s: LiveCall | null) => LiveCall | null)): void {
  state = typeof next === 'function' ? next(state) : next;
  emit();
}

export function useLiveCall(): LiveCall | null {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => null,
  );
}

const TERMINAL = new Set<CallStatus>(['completed', 'missed', 'no_answer', 'busy', 'failed', 'cancelled']);

export function applyUpdate(u: Pick<CallUpdate, 'callId' | 'status' | 'answeredAt' | 'endedAt' | 'talkSeconds' | 'hasRecording'>): void {
  setLiveCall((s) => {
    if (!s || s.callId !== u.callId) return s;
    const ended = TERMINAL.has(u.status);
    return {
      ...s,
      status: u.status,
      answeredAt: u.answeredAt ? Date.parse(u.answeredAt) : s.answeredAt,
      endedAt: u.endedAt ? Date.parse(u.endedAt) : ended ? (s.endedAt ?? Date.now()) : null,
      talkSeconds: u.talkSeconds ?? s.talkSeconds,
      hasRecording: s.hasRecording || u.hasRecording,
      outcomeOpen: s.outcomeOpen || (ended && !s.outcomeSaved),
    };
  });
}

let starting = false;

/** Start a call. Returns the call, or null after showing why it could not start. */
export async function launchCall(target: { leadId?: string; contactId?: string; queueItemId?: string }): Promise<StartedCall | null> {
  if (starting) return null;
  const live = getLiveCall();
  if (live && !TERMINAL.has(live.status)) {
    toast.error('You are already on a call. Hang up first.');
    return null;
  }
  starting = true;
  try {
    const res = await startCall(target);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    const c = res.data;
    setLiveCall({ ...c, startedAt: Date.now(), answeredAt: null, endedAt: null, talkSeconds: null, hasRecording: false, outcomeOpen: false, outcomeSaved: false });
    return c;
  } finally {
    starting = false;
  }
}

// One dock renders at a time even when several components mount one (mobile and desktop layouts).
const docks: number[] = [];
let dockSeq = 0;
const dockListeners = new Set<() => void>();

export function useIsPrimaryDock(): boolean {
  const id = React.useMemo(() => ++dockSeq, []);
  React.useEffect(() => {
    docks.push(id);
    for (const l of dockListeners) l();
    return () => {
      docks.splice(docks.indexOf(id), 1);
      for (const l of dockListeners) l();
    };
  }, [id]);
  return React.useSyncExternalStore(
    (cb) => {
      dockListeners.add(cb);
      return () => dockListeners.delete(cb);
    },
    () => docks[0] === id,
    () => false,
  );
}
