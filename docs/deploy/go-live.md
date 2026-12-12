# Going live: Vercel (Mumbai) and Supabase (Mumbai)

Nothing here has been run. Creating accounts, choosing paid plans and pointing the domain are decisions for
Pranjal Properties and The Plugin; check current prices on each provider's site before signing up.

## Target layout

| Piece | Where | Why |
| --- | --- | --- |
| Next.js app | Vercel, function region `bom1` (Mumbai), pinned in `vercel.json` | Pages and server actions run next to the database and the users |
| Postgres, storage, realtime | Supabase project in `ap-south-1` (Mumbai) | Data stays in India (DPDP), low latency from `bom1` |
| Background worker (`pnpm worker`) | A small always-on Node host in Mumbai (Railway, Fly.io `bom`, or a VPS) | pg-boss needs a long-running process for reminders, messages, rollups and retention |
| DNS and email sending | Existing domain registrar; Resend or SES with SPF, DKIM and DMARC | Deliverability for demand letters and alerts |

## Steps

1. **Supabase**: create the project in Mumbai. Under Database, copy the direct connection string (port 5432) for
   `DATABASE_URL` (migrations, seed, worker) and the transaction pooler string (port 6543) for `DATABASE_URL_APP`.
   The app connection uses `prepare: false`, which the pooler needs.
2. **Roles**: run `pnpm db:migrate` against the new database. Migration `0004_rls.sql` creates `app_user`; set its
   password (`alter role app_user password '...'`) and put it in `DATABASE_URL_APP`. Then run `pnpm check:rls`.
3. **Do not run the demo seed in production.** There is no production onboarding script yet (open item): create the
   organisation, its first branch and the first director with a short SQL or seed script using the confirmed
   company details, then invite the team from `/app/settings/users`.
4. **Secrets** in Vercel and the worker host (never in git):
   - `AUTH_SECRET` (64 random characters) and `DATA_ENCRYPTION_KEY` (`openssl rand -hex 32`). Back the key up
     somewhere safe: losing it makes stored webhook secrets unreadable.
   - `NEXT_PUBLIC_SITE_URL=https://<domain>`, `SITE_NOINDEX=false` only on production.
   - Storage: the Supabase and S3 storage adapters are stubs today (open item). Vercel's disk is not persistent, so
     one of them must be finished before launch. Realtime: `REALTIME_ADAPTER=supabase`.
   - Adapter keys from `docs/guides/integrations.md`, and `LIVE_MODE=true` only once each one is tested.
5. **Worker**: deploy the same repository with start command `pnpm worker` and the same env. Keep one instance;
   pg-boss is safe with more, but one is enough at this size.
6. **Vercel**: import the repository, framework Next.js, build `pnpm build`. Confirm the function region shows
   `bom1`. Add the domain and let Vercel issue the certificate.
7. **Before switching DNS**: run the Playwright suite against the preview URL, Lighthouse on home, search and a
   listing (targets in `docs/plan/decisions.md` ADR-031), and check `/robots.txt` allows crawling.
8. **After go-live**: register WhatsApp templates and DLT headers, point portal and ad webhooks at
   `https://<domain>/api/webhooks/...`, and rotate every webhook secret from `/app/settings/integrations`.

## Data residency and backups

- Database, files and realtime stay in Supabase Mumbai. Vercel `bom1` processes requests in Mumbai; static assets
  are cached on Vercel's global edge, which holds no personal data.
- Turn on point-in-time recovery in Supabase and test a restore before launch.
- Map tiles: public OpenStreetMap tiles are not allowed for production traffic; set `NEXT_PUBLIC_MAP_TILE_URL` to a
  tile provider with an Indian or global CDN.
- AI: the Claude API processes prompts outside India. Lead summaries send names and requirements; keep `LIVE_MODE`
  off for the AI adapter until the privacy notice mentions it.
