# Jobs, realtime and dev tooling (M1 lane C)

## Background jobs (pg-boss)
- Queues: `src/lib/jobs/queues.ts` (typed payloads for every queue in architecture.md section 10).
- Enqueue from server code: `await enqueue('lead.route', { orgId, leadId })`. Idempotency: `{ singletonKey, singletonSeconds }`.
- Worker: `pnpm worker` (also started by `pnpm dev`). Handlers are registered in `src/worker/register.ts`.
- The worker runs with `--conditions=react-server` so modules that import `server-only` load outside Next.

## Realtime
- Server: `publish(topic, event, data)` or `toastUser(userId, toast)` from `@/lib/realtime/server`.
- Client: `useRealtime(topic, handler)` and `usePresence(topic, onMembers)` from `@/lib/realtime/client`.
- Default adapter (any Postgres): `pg_notify('realtime', ...)` -> per-process LISTEN hub -> SSE at `/api/realtime?topics=...`, Last-Event-ID replay (200 per topic), 20 s heartbeat, client backoff 0.5 s to 15 s.
- Supabase adapter (laptop with `supabase start`): set `REALTIME_ADAPTER=supabase`, `NEXT_PUBLIC_REALTIME_ADAPTER=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (values from `supabase status`). Private channels with RLS on `realtime.messages` arrive with M4.
- Topics allowed by `/api/realtime`: `user:{own id}`, `org:{own org}` and `org:{own org}:*`, `lead:*`, `presence:*`.

## Try the round trip
1. `pnpm dev`, sign in, then in the browser console: `fetch('/api/dev/ping', { method: 'POST' })`. The shell shows "Worker is running" as a toast once it subscribes to `user:{id}`.
2. Without a browser: `pnpm worker` in one terminal, `pnpm ping` in another (prints the round trip; about 50 to 100 ms locally).

## Tests and budgets
- `pnpm test:unit` (Vitest; integration tests need Postgres at DATABASE_URL). DOM tests: `*.dom.test.tsx` with `// @vitest-environment jsdom`.
- `pnpm e2e` (Playwright). Where browser downloads are blocked set `PW_CHROME_PATH=/usr/bin/google-chrome`. To test an already running server: `E2E_BASE_URL=http://localhost:3000`.
- `pnpm size` after `pnpm build`: per-route first-load JS (gz). Budgets: app 200 KB, public 100 KB.
- `pnpm lhci` (set `CHROME_PATH` if Chrome is not on the default path).
- `pnpm check` = typecheck + lint + unit tests. `pnpm check:em-dash` scans UI copy and messages.

## Perf panel
`<PerfPanel />` from `@/components/dev/perf-panel` (dev only). Toggle with Shift+P outside text fields, or Ctrl/Cmd+Shift+P. Shows Web Vitals, route transitions (150 ms budget), realtime lag and server timings recorded with `timed()` from `@/lib/perf/server`.
