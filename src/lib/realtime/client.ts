'use client';
// Client realtime: one shared EventSource per tab (SSE adapter) or Supabase channels (NEXT_PUBLIC_REALTIME_ADAPTER=supabase).
// Usage: useRealtime(`user:${session.userId}`, (e) => { if (e.event === 'toast') toast(e.data.title) })
import { useEffect, useRef } from 'react';
import type { RealtimeEvent, Topic } from '@/integrations/realtime/types';

type Handler = (e: RealtimeEvent) => void;

interface Manager {
  handlers: Map<Topic, Set<Handler>>;
  source: EventSource | null;
  key: string;
  lastEventId: string | null;
  attempt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const m: Manager = { handlers: new Map(), source: null, key: '', lastEventId: null, attempt: 0, timer: null };

/** Exponential backoff with jitter: 0.5 s, 1 s, 2 s ... capped at 15 s. Exported for tests. */
export function backoffMs(attempt: number, rand: () => number = Math.random): number {
  const base = Math.min(15_000, 500 * 2 ** attempt);
  return Math.round(base * (0.75 + rand() * 0.5));
}

function dispatch(e: RealtimeEvent): void {
  m.lastEventId = e.id;
  const lag = Date.now() - e.ts;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pranjal:realtime-lag', { detail: { lag, event: e.event } }));
  }
  for (const h of m.handlers.get(e.topic) ?? []) h(e);
}

function connectSse(): void {
  const topics = [...m.handlers.keys()].sort();
  const key = topics.join(',');
  if (key === m.key && m.source) return;
  m.source?.close();
  m.source = null;
  m.key = key;
  if (m.timer) clearTimeout(m.timer);
  if (topics.length === 0) return;
  const params = new URLSearchParams({ topics: key });
  if (m.lastEventId) params.set('lastEventId', m.lastEventId);
  const es = new EventSource(`/api/realtime?${params.toString()}`);
  m.source = es;
  es.addEventListener('ready', () => {
    m.attempt = 0;
  });
  es.addEventListener('message', (ev) => {
    try {
      dispatch(JSON.parse((ev as MessageEvent<string>).data) as RealtimeEvent);
    } catch {
      /* ignore malformed */
    }
  });
  es.onerror = () => {
    es.close();
    if (m.source !== es) return;
    m.source = null;
    m.key = '';
    m.timer = setTimeout(connectSse, backoffMs(m.attempt++));
  };
}

// Supabase path, loaded lazily so the SSE path ships no supabase-js.
const supaChannels = new Map<Topic, { unsubscribe: () => Promise<unknown> }>();
async function connectSupabase(topic: Topic): Promise<void> {
  if (supaChannels.has(topic)) return;
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error('Supabase realtime needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const client = createClient(url, anon);
  const ch = client
    .channel(topic)
    .on('broadcast', { event: '*' }, (msg: { payload: unknown }) => dispatch(msg.payload as RealtimeEvent))
    .subscribe();
  supaChannels.set(topic, ch);
}

const useSupabase = process.env.NEXT_PUBLIC_REALTIME_ADAPTER === 'supabase';

export function subscribeTopic(topic: Topic, handler: Handler): () => void {
  const set = m.handlers.get(topic) ?? new Set<Handler>();
  set.add(handler);
  m.handlers.set(topic, set);
  if (useSupabase) void connectSupabase(topic);
  else connectSse();
  return () => {
    const s = m.handlers.get(topic);
    s?.delete(handler);
    if (s && s.size === 0) {
      m.handlers.delete(topic);
      const ch = supaChannels.get(topic);
      if (ch) {
        void ch.unsubscribe();
        supaChannels.delete(topic);
      }
      if (!useSupabase) connectSse();
    }
  };
}

/** Subscribe a component to a topic. The handler can change between renders without resubscribing. */
export function useRealtime(topic: Topic | null | undefined, handler: Handler): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!topic) return;
    return subscribeTopic(topic, (e) => ref.current(e));
  }, [topic]);
}

/** Joins a presence topic (SSE path) and keeps the member list in sync via `presence` events. */
export function usePresence(topic: Topic | null | undefined, onMembers: (members: unknown[]) => void): void {
  const ref = useRef(onMembers);
  useEffect(() => {
    ref.current = onMembers;
  });
  useEffect(() => {
    if (!topic) return;
    const connectionId = crypto.randomUUID();
    const post = (action: 'join' | 'leave') =>
      fetch('/api/realtime/presence', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ topic, action, connectionId }),
        keepalive: action === 'leave',
      })
        .then((r) => (r.ok ? (r.json() as Promise<{ members: unknown[] }>) : null))
        .then((j) => j && ref.current(j.members))
        .catch(() => {});
    void post('join');
    const off = subscribeTopic(topic, (e) => {
      if (e.event === 'presence') ref.current((e.data as { members: unknown[] }).members);
    });
    return () => {
      off();
      void post('leave');
    };
  }, [topic]);
}
