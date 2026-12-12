// Canonical listing paths for proxy.ts. With Cache Components a permanentRedirect() thrown while a page streams
// reaches the browser as a client-side redirect on a 200, which crawlers do not follow. Old or mistyped listing
// URLs are therefore answered here with a real 308 before any rendering. Same pattern as the CMS redirect map:
// a Map in memory, refreshed in the background every 30 s, its own small owner connection (no app DB client).
import postgres from 'postgres';
import { codeFromSlug, listingPath } from './urls';

interface State {
  map: Map<string, string> | null;
  loadedAt: number;
  loading: Promise<void> | null;
  sql: postgres.Sql | null;
}

const TTL_MS = 30_000;
const PUBLIC_STATUSES = ['available', 'on_hold', 'under_offer', 'sold', 'rented'];
const g = globalThis as unknown as { __posListingPathState?: State };
const state: State = (g.__posListingPathState ??= { map: null, loadedAt: 0, loading: null, sql: null });

function db(): postgres.Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  state.sql ??= postgres(url, { max: 1, idle_timeout: 60, prepare: false, onnotice: () => {} });
  return state.sql;
}

async function load(): Promise<void> {
  const sql = db();
  if (!sql) {
    state.map = new Map();
    state.loadedAt = Date.now();
    return;
  }
  const org = process.env.SITE_ORG_SLUG ?? 'pranjal-properties';
  const rows = await sql<{ code: string; slug: string; property_type: string; mm: string }[]>`
    select l.code, l.slug, l.property_type::text as property_type, m.slug as mm
    from listings l
    join organisations o on o.id = l.organisation_id
    join micro_markets m on m.id = l.micro_market_id
    where o.slug = ${org} and o.deleted_at is null and l.is_published and l.deleted_at is null
      and l.status::text = any(${PUBLIC_STATUSES})`;
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.code.toUpperCase(), listingPath({ propertyType: r.property_type, localitySlug: r.mm, slug: r.slug }));
  state.map = map;
  state.loadedAt = Date.now();
}

function refresh(): Promise<void> {
  state.loading ??= load()
    .catch((e: unknown) => {
      console.warn('[listing-paths] load failed', (e as Error).message);
      state.map ??= new Map();
      state.loadedAt = Date.now();
    })
    .finally(() => {
      state.loading = null;
    });
  return state.loading;
}

/**
 * For a /property/... request, the canonical path when the request is for a known listing under another
 * address; null when it is already canonical, or the code is unknown (the page then renders its not-found).
 * Never throws.
 */
export async function canonicalListingRedirect(pathname: string): Promise<string | null> {
  try {
    if (!pathname.startsWith('/property/')) return null;
    const last = pathname.replace(/\/+$/, '').split('/').pop() ?? '';
    const code = codeFromSlug(last);
    if (!code) return null;
    if (!state.map) await refresh();
    else if (Date.now() - state.loadedAt > TTL_MS) void refresh();
    let target = state.map?.get(code) ?? null;
    if (!target && Date.now() - state.loadedAt > 2_000) {
      // A listing published in the last few seconds: one fresh load before giving up.
      await refresh();
      target = state.map?.get(code) ?? null;
    }
    if (!target || target === pathname) return null;
    return target;
  } catch {
    return null;
  }
}
