// SSE adapter: publish = pg_notify('realtime', json); a per-process hub LISTENs once and fans out to subscribers.
import postgres from 'postgres';
import {
  MAX_NOTIFY_BYTES,
  type PresenceMember,
  type PresenceStore,
  type RealtimeEvent,
  type RealtimeServerAdapter,
  type Topic,
} from './types';

export const PG_CHANNEL = 'realtime';
const REPLAY_PER_TOPIC = 200;

type Listener = (e: RealtimeEvent) => void;

interface HubState {
  sql?: postgres.Sql;
  listening?: Promise<void>;
  subs: Map<Topic, Set<Listener>>;
  buffer: Map<Topic, RealtimeEvent[]>;
  seq: number;
  presence: Map<Topic, Map<string, PresenceMember>>;
}

const g = globalThis as unknown as { __rtHub?: HubState };
const hub: HubState = (g.__rtHub ??= { subs: new Map(), buffer: new Map(), seq: 0, presence: new Map() });

function ownerSql(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  hub.sql ??= postgres(url, { max: 2, onnotice: () => {} });
  return hub.sql;
}

export function nextEventId(now = Date.now()): string {
  hub.seq = (hub.seq + 1) % 1_000_000;
  return `${now}-${hub.seq}`;
}

/** Builds the NOTIFY payload, truncating oversized data to its id only. Exported for tests. */
export function encodeEvent<T>(topic: Topic, event: string, data: T, now = Date.now()): string {
  const e: RealtimeEvent<T> = { id: nextEventId(now), topic, event, data, ts: now };
  let json = JSON.stringify(e);
  if (Buffer.byteLength(json, 'utf8') > MAX_NOTIFY_BYTES) {
    const id = data && typeof data === 'object' && 'id' in data ? (data as { id: unknown }).id : null;
    json = JSON.stringify({ ...e, data: { id }, truncated: true });
  }
  return json;
}

function deliver(e: RealtimeEvent): void {
  const buf = hub.buffer.get(e.topic) ?? [];
  buf.push(e);
  if (buf.length > REPLAY_PER_TOPIC) buf.shift();
  hub.buffer.set(e.topic, buf);
  for (const l of hub.subs.get(e.topic) ?? []) {
    try {
      l(e);
    } catch (err) {
      console.error('[realtime] listener error', err);
    }
  }
}

/** Starts the single LISTEN for this process (idempotent). */
export function ensureListening(): Promise<void> {
  hub.listening ??= ownerSql()
    .listen(PG_CHANNEL, (payload) => {
      try {
        deliver(JSON.parse(payload) as RealtimeEvent);
      } catch (err) {
        console.error('[realtime] bad payload', err);
      }
    })
    .then(() => undefined)
    .catch((err: unknown) => {
      hub.listening = undefined;
      throw err;
    });
  return hub.listening;
}

/** Subscribe to topics. Replays buffered events newer than lastEventId first. Returns unsubscribe. */
export function subscribe(topics: Topic[], listener: Listener, lastEventId?: string | null): () => void {
  if (lastEventId) {
    const [msStr, seqStr] = lastEventId.split('-');
    const ms = Number(msStr);
    const sq = Number(seqStr);
    const replay = topics
      .flatMap((t) => hub.buffer.get(t) ?? [])
      .filter((e) => {
        const [m, s] = e.id.split('-').map(Number) as [number, number];
        return m > ms || (m === ms && s > sq);
      })
      .sort((a, b) => a.ts - b.ts);
    replay.forEach(listener);
  }
  for (const t of topics) {
    const set = hub.subs.get(t) ?? new Set<Listener>();
    set.add(listener);
    hub.subs.set(t, set);
  }
  return () => {
    for (const t of topics) {
      const set = hub.subs.get(t);
      set?.delete(listener);
      if (set && set.size === 0) hub.subs.delete(t);
    }
  };
}

export const sseAdapter: RealtimeServerAdapter = {
  kind: 'sse',
  async publish(topic, event, data) {
    const payload = encodeEvent(topic, event, data);
    await ownerSql()`select pg_notify(${PG_CHANNEL}, ${payload})`;
  },
};

/** In-memory presence (single process; good for dev and one-instance deploys). Broadcasts `presence` events. */
export const ssePresence: PresenceStore = {
  join(topic, member) {
    const m = hub.presence.get(topic) ?? new Map<string, PresenceMember>();
    m.set(member.connectionId, member);
    hub.presence.set(topic, m);
    const list = [...m.values()];
    void sseAdapter.publish(topic, 'presence', { members: list }).catch(() => {});
    return list;
  },
  leave(topic, connectionId) {
    const m = hub.presence.get(topic);
    m?.delete(connectionId);
    const list = m ? [...m.values()] : [];
    if (m && m.size === 0) hub.presence.delete(topic);
    void sseAdapter.publish(topic, 'presence', { members: list }).catch(() => {});
    return list;
  },
  list(topic) {
    return [...(hub.presence.get(topic)?.values() ?? [])];
  },
};

/** For tests: close the owner connection used by this hub. */
export async function closeHub(): Promise<void> {
  const sql = hub.sql;
  hub.sql = undefined;
  hub.listening = undefined;
  hub.subs.clear();
  hub.buffer.clear();
  await sql?.end({ timeout: 2 });
}
