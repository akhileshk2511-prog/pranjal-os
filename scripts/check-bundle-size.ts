// Per-route first-load JS budget (gzipped), from Next's .next/diagnostics/route-bundle-stats.json.
// Admin, portal, kiosk and auth routes: 200 KB. Public site routes: 100 KB. Run after `pnpm build`.
// (size-limit cannot map chunks to routes, so this script enforces the budgets from design-system.md.)
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const STATS = '.next/diagnostics/route-bundle-stats.json';
const KB = 1024;
const ADMIN_BUDGET = 200 * KB;
const PUBLIC_BUDGET = 100 * KB;
const APP_PREFIXES = ['/app', '/portal', '/kiosk', '/login', '/auth'];
const SKIP = new Set(['/_not-found', '/_global-error']);

interface RouteStat {
  route: string;
  firstLoadChunkPaths: string[];
}

if (!existsSync(STATS)) {
  console.error(`${STATS} not found. Run \`pnpm build\` first.`);
  process.exit(1);
}
const stats = JSON.parse(readFileSync(STATS, 'utf8')) as RouteStat[];
const cache = new Map<string, number>();
const gz = (p: string): number => {
  let n = cache.get(p);
  if (n === undefined) {
    n = existsSync(p) ? gzipSync(readFileSync(p), { level: 9 }).length : 0;
    cache.set(p, n);
  }
  return n;
};

// Chunks every route loads (React, Next runtime). Shown separately so route-owned growth is visible.
const routes = stats.filter((s) => !SKIP.has(s.route));
const shared = new Set(
  routes.length ? routes[0]!.firstLoadChunkPaths.filter((p) => routes.every((r) => r.firstLoadChunkPaths.includes(p))) : [],
);
const frameworkKb = ([...shared].filter((p) => p.endsWith('.js')).reduce((a, p) => a + gz(p), 0) / KB).toFixed(1);

let failed = 0;
const rows = routes
  .map((s) => {
    const isApp = APP_PREFIXES.some((p) => s.route === p || s.route.startsWith(`${p}/`));
    const budget = isApp ? ADMIN_BUDGET : PUBLIC_BUDGET;
    const bytes = s.firstLoadChunkPaths.filter((p) => p.endsWith('.js')).reduce((a, p) => a + gz(p), 0);
    const ok = bytes <= budget;
    if (!ok) failed++;
    const own = s.firstLoadChunkPaths.filter((p) => p.endsWith('.js') && !shared.has(p)).reduce((a, p) => a + gz(p), 0);
    return {
      route: s.route,
      kind: isApp ? 'app' : 'public',
      kb: (bytes / KB).toFixed(1),
      routeOwnKb: (own / KB).toFixed(1),
      budget: budget / KB,
      ok,
    };
  })
  .sort((a, b) => Number(b.kb) - Number(a.kb));

console.log(`Shared framework JS (every route): ${frameworkKb} KB gz`);
console.table(rows);
if (failed) {
  console.error(`${failed} route(s) over the JS budget.`);
  process.exit(1);
}
console.log('All routes within JS budgets.');
