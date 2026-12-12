// Redirect lookup for proxy.ts. Runs on every public request, so it must be a Map lookup: the rules are
// loaded once, refreshed in the background every 15 s, and reloaded at once when an admin edit bumps
// the version. Hit counts are buffered and written every 30 s. No 'server-only' and no app DB client
// here, because the proxy bundle is built separately; it opens one small owner connection of its own.
import postgres from 'postgres';
import { redirectVersion } from './version';

interface Rule {
  id: string;
  to: string;
  code: number;
}
interface State {
  map: Map<string, Rule> | null;
  loadedAt: number;
  version: number;
  loading: Promise<void> | null;
  hits: Map<string, number>;
  flushing: boolean;
  sql: postgres.Sql | null;
}

const TTL_MS = 15_000;
const g = globalThis as unknown as { __posRedirectState?: State };
const state: State = (g.__posRedirectState ??= { map: null, loadedAt: 0, version: -1, loading: null, hits: new Map(), flushing: false, sql: null });

function db(): postgres.Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  state.sql ??= postgres(url, { max: 1, idle_timeout: 60, prepare: false, onnotice: () => {} });
  return state.sql;
}

async function load(): Promise<void> {
  const sql = db();
  const version = redirectVersion();
  if (!sql) {
    state.map = new Map();
    state.loadedAt = Date.now();
    state.version = version;
    return;
  }
  const slug = process.env.SITE_ORG_SLUG ?? 'pranjal-properties';
  const rows = await sql<{ id: string; from_path: string; to_path: string; status_code: number }[]>`
    select r.id, r.from_path, r.to_path, r.status_code from redirects r join organisations o on o.id = r.organisation_id
    where o.slug = ${slug} and o.deleted_at is null and r.deleted_at is null and r.is_active`;
  const map = new Map<string, Rule>();
  for (const r of rows) map.set(r.from_path, { id: r.id, to: r.to_path, code: r.status_code });
  state.map = map;
  state.loadedAt = Date.now();
  state.version = version;
}

function refresh(): Promise<void> {
  state.loading ??= load()
    .catch((e: unknown) => {
      console.warn('[redirects] load failed', (e as Error).message);
      state.map ??= new Map();
      state.loadedAt = Date.now();
    })
    .finally(() => {
      state.loading = null;
    });
  return state.loading;
}

function countHit(id: string) {
  state.hits.set(id, (state.hits.get(id) ?? 0) + 1);
  if (state.flushing) return;
  state.flushing = true;
  const t = setTimeout(() => {
    const batch = [...state.hits.entries()];
    state.hits.clear();
    state.flushing = false;
    const sql = db();
    if (!sql || !batch.length) return;
    const ids = batch.map(([i]) => i);
    const counts = batch.map(([, c]) => c);
    sql`update redirects r set hits = r.hits + b.c from unnest(${ids}::uuid[], ${counts}::int[]) as b(id, c) where r.id = b.id`.catch(() => {});
  }, 30_000);
  t.unref?.();
}

export function normaliseRequestPath(pathname: string): string {
  let p = pathname.toLowerCase();
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep raw */
  }
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p;
}

/** Returns the redirect for a request path, or null. Never throws. */
export async function lookupRedirect(pathname: string): Promise<{ to: string; code: number } | null> {
  try {
    if (!state.map || state.version !== redirectVersion()) await refresh();
    else if (Date.now() - state.loadedAt > TTL_MS) void refresh();
    const map = state.map;
    if (!map || map.size === 0) return null;
    const rule = map.get(normaliseRequestPath(pathname));
    if (!rule) return null;
    countHit(rule.id);
    return { to: rule.to, code: rule.code };
  } catch {
    return null;
  }
}
