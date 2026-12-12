# Pranjal OS

Website, CMS, property management and CRM for Pranjal Properties, built as one Next.js app. Every outside service
(WhatsApp, SMS, email, telephony, ads, e-sign, AI) sits behind an adapter with a mock, so it runs fully offline.
Nothing contacts a real person or service unless `LIVE_MODE=true` and that adapter's keys are set.

## Run it in 5 commands

You need Node 22, pnpm (`corepack enable`) and Postgres 16 (local, or `supabase start`).

```bash
pnpm install
cp .env.example .env        # then set DATABASE_URL, DATABASE_URL_APP and AUTH_SECRET
pnpm db:fresh               # migrations, row level security, demo seed (about 7 s)
pnpm dev                    # web on http://localhost:3000 plus the background worker
open http://localhost:3000/login
```

Demo logins are listed on the login page in development (password: `SEED_DEMO_PASSWORD`, `Pranjal@2026` by default).
All seeded people use fake `+91 90000 0XXXX` numbers and `example.com` emails.

For the fastest local experience use a production build: `pnpm build && pnpm start` (and `pnpm worker` in a second terminal).

## Checks

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Route types and `tsc --noEmit` (strict) |
| `pnpm lint` | ESLint |
| `pnpm test:unit` | Vitest (needs the seeded database for `*-db` tests) |
| `scripts/e2e-batched.sh` | Full Playwright suite in two batches against `pnpm dev` |
| `pnpm check:rls` | Every tenant table has row level security scoped to the organisation |
| `pnpm check:em-dash` | No em or en dashes in UI copy |
| `pnpm check:env` | Explains what is missing in `.env` |

## Where things are

- `docs/plan`: product requirements, architecture, data model, decisions (ADRs), sitemap, design system, build plan.
- `docs/guides`: admin guide, integration guide, local development notes.
- `docs/adapters`: provider specific notes (WhatsApp, telephony, portals, Meta and Google lead forms, MCP).
- `docs/security`: security review and how the controls work.
- `docs/deploy`: going live on Vercel (Mumbai) and Supabase (Mumbai).
- API reference: `GET /api/v1/openapi.json`, with a playground at `/app/dev/playground`.

## Rules the code follows

TypeScript strict; every database query runs as `app_user` under row level security inside `withOrg()`; every
change goes through the `action()` wrapper (validation, permission check, audit row); money is stored in paise;
Indian number formats; no em dashes in UI copy; no claims about Pranjal Properties beyond the confirmed facts.
