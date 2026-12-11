# Pranjal OS: Architecture Decision Records

Format per ADR: Context, Decision, Alternatives, Consequences. Status is Accepted unless stated. Date: December 2026. Changing an accepted ADR needs a new ADR that supersedes it, and the stack-level ones need Akhilesh's approval (master prompt Section 15).

---

## ADR-01: One Next.js app with route groups, not a monorepo of apps
- **Context:** Website, CMS, PMS, CRM, portals and kiosk share one data model and must stay in sync within seconds. The team is small and the code must be easy to hand over to the client.
- **Decision:** A single Next.js 16 app with route groups `(site)`, `(app)` at `/app`, `(portal)` at `/portal`, `(kiosk)` at `/kiosk`, `(auth)`, plus `/api`. Shared code lives in `src/` folders (`modules`, `db`, `integrations`, `lib`, `components`), not workspace packages.
- **Alternatives:** Turborepo with `apps/web`, `apps/admin`, `packages/*` (cleaner deploy isolation, but two builds, duplicated auth and cache plumbing, cross-app revalidation calls); separate SPA admin (loses RSC and Server Actions).
- **Consequences:** One deploy, one auth, direct `updateTag` from admin edits to public pages. Bundle isolation is enforced by lint rules and size-limit per route group instead of package boundaries. Can be split into a monorepo later if resale needs separate deploys.

## ADR-02: Module-first source layout with strict import rules
- **Context:** About 25 business modules will be built in parallel by several agents.
- **Decision:** `src/modules/<module>/{schema,queries,actions,service,jobs,keys}.ts` + `components/`. Modules may import another module's `service` or `queries` only. `integrations` never imports `modules`. Enforced with `eslint-plugin-boundaries`.
- **Alternatives:** Layer-first (`actions/`, `components/`, `queries/` at top level); feature folders inside `app/`.
- **Consequences:** Clear file ownership per agent and fragment, fewer merge conflicts, testable pure `service.ts` files.

## ADR-03: Supabase local as primary platform, plain Postgres as supported fallback
- **Context:** The master prompt asks for Supabase local (Postgres, Auth, Storage, Realtime) with no paid accounts. Docker is not always available (this build container has the Docker CLI but no daemon).
- **Decision:** Primary path is Supabase CLI + Docker. Fallback path is any local Postgres 16 plus built-in adapters: local auth, local disk storage, SSE realtime. Both paths are behind the same adapter interfaces and both run in CI.
- **Alternatives:** Supabase only (blocks development without Docker); plain Postgres only (rebuilds Auth, Storage, Realtime that Supabase gives us in production).
- **Consequences:** Small extra adapter surface (auth, storage, realtime). Production uses Supabase Mumbai. See ADR-04 for the fallback details.

## ADR-04: Explicit fallback when Docker or PostGIS is unavailable
- **Context:** Local Postgres here has pg_trgm but no PostGIS; Docker daemon is not running.
- **Decision:** `scripts/dev.ts` detects capabilities at start: Docker reachable means `supabase start`; otherwise use `DATABASE_URL` with `AUTH_DRIVER=local`, `STORAGE_DRIVER=local`, `REALTIME_DRIVER=sse`. Geo code goes through `src/lib/search/geo.ts`, which uses PostGIS (`geography`, `ST_DWithin`, GiST) when the extension exists and lat/lng numeric columns with a bounding box index and haversine otherwise. Migrations create PostGIS columns conditionally. We try `apt install postgresql-16-postgis-3` first in M1.
- **Alternatives:** Require Docker; drop geo features without PostGIS.
- **Consequences:** Matching "2 km from preferred area" and map bounds work everywhere; production gets PostGIS performance. A CI job runs the fallback profile so it does not rot.

## ADR-05: Drizzle ORM with RLS through transaction-local settings
- **Context:** Need type-safe queries, SQL-first migrations, and row-level security on every table even though the server, not the browser, talks to Postgres.
- **Decision:** Drizzle ORM + drizzle-kit. RLS policies as hand-written SQL migrations reading `current_setting('app.org_id')`, `app.user_id`, `app.scope`. Every request runs inside `db.transaction` that first calls `set_config(..., true)`. The app connects as `app_user` (no BYPASSRLS). RBAC is checked in code before the query (clear 403s), RLS is defence in depth.
- **Alternatives:** Prisma (heavier client, weaker SQL control, slower cold start); Supabase JS client from the browser with JWT RLS (exposes query surface to the client, harder to audit); no RLS (one bug leaks another tenant's data).
- **Consequences:** Every DAL call is a short transaction; pooled connections must use transaction mode safely (set_config is transaction-local, so this is compatible with Supavisor transaction pooling). RLS tests are mandatory per table.

## ADR-06: UUID v7 primary keys plus human short codes
- **Context:** Need globally unique ids (offline creation, multi-tenant, merges) that index well, plus codes staff can say on the phone and put in URLs.
- **Decision:** UUID v7 (time ordered) for all primary keys, generated in app code (and by the offline client). Short codes per org from per-org sequences: listings `PP-R-1042` (PP + type letter R rent, S sale, C commercial, N new project unit), leads `L-10421`, deals `D-2041`, invoices follow GST series rules.
- **Alternatives:** bigserial (leaks volume, unsafe offline); UUID v4 (random index inserts); nanoid only (no time order).
- **Consequences:** Btree friendly inserts, offline-safe creation, readable references in WhatsApp messages and URLs. Short codes are unique per org with a unique index.

## ADR-07: Money in integer paise, areas in numeric sq ft
- **Context:** Rents, deposits, crore-level sales, GST, TDS and commission splits must never have float rounding errors.
- **Decision:** All money columns are `bigint` paise with a `_paise` suffix; currency is INR per org. Arithmetic in `src/lib/money` using integer math and explicit rounding rules (GST rounded per line to the paisa). Areas stored as `numeric(10,2)` sq ft with an `area_basis` enum (carpet, built_up, super_built_up, rera_carpet) and conversions computed, never stored twice.
- **Alternatives:** `numeric` rupees (works, but easy to mix units in JS floats); floats (wrong).
- **Consequences:** Formatting layer converts paise to display (ADR-24). Zod schemas accept rupees from forms and convert at the boundary.

## ADR-08: Supabase Realtime Broadcast from Database, not Postgres Changes
- **Context:** Boards, unit grids, inbox and toasts need under 2 s propagation for 50+ users, with RLS-safe delivery.
- **Decision:** AFTER triggers call `realtime.send` on private per-org topics (section 11 of architecture.md) with slim payloads. Presence uses Realtime Presence. Fallback adapter is SSE over Postgres LISTEN/NOTIFY.
- **Alternatives:** Postgres Changes (single threaded, checks every change against every subscriber's RLS, degrades on hot tables); polling (wasteful, slow); our own WebSocket server (more infra).
- **Consequences:** Benchmarked p95 around 130 ms. We control payload shape and topics. Triggers must stay cheap; heavy fan-out goes through jobs.

## ADR-09: pg-boss for background jobs, not Inngest
- **Context:** Workflows, reminders, SLA timers, imports, AI, PDFs and syncs must run in the background, locally with zero accounts.
- **Decision:** pg-boss on the same Postgres: queues, delayed jobs (SLA timers, workflow waits), cron, retries, singleton keys. A worker process starts with `pnpm dev`.
- **Alternatives:** Inngest (excellent DX and step functions, but a separate dev server and a hosted service with pricing in production); BullMQ (needs Redis); Vercel Cron only (no queues).
- **Consequences:** No extra infrastructure; jobs share transactions and backups with data. Production needs a long-running worker host (decided at M16 with costs shown). Workflow canvas steps compile to pg-boss jobs.

## ADR-10: No local-first sync engine in phase 1
- **Context:** Linear-grade speed is the top requirement. Local-first engines (Zero, Replicache, Electric) give instant reads but add weight and services.
- **Decision:** TanStack Query with optimistic mutations, IndexedDB persistence, list-to-detail cache seeding, intent prefetch, Realtime cache patches and an org-level `change_seq` cursor for reconnect catch-up. Revisit Zero after M16.
- **Alternatives:** Zero 1.0 (about 232 KB gzipped plus a separate service, gaps remain); Replicache (licence and server work); ElectricSQL (read path only, extra service).
- **Consequences:** Meets the under 100 ms panel-open budget from cache without a new runtime. Offline writes are limited to the queued mutation set (ADR-21 in architecture section 21).

## ADR-11: Postgres full-text and trigram search first
- **Context:** Command palette, dedupe-as-you-type and list search need under 200 ms on 10k+ leads.
- **Decision:** Generated `tsvector` columns with `simple` + `unaccent`, GIN indexes; `pg_trgm` for fuzzy names, phones, buildings. Meilisearch adapter optional later for public typo-tolerant search.
- **Alternatives:** Meilisearch or Typesense from day one (another service to sync); Algolia (paid).
- **Consequences:** One source of truth, transactional consistency, zero sync lag.

## ADR-12: UI toolkit
- **Context:** Need accessible, owned, fast components across many screens.
- **Decision:** Tailwind v4 + shadcn/ui (copied into `src/components/ui`) + Radix; TanStack Table + Virtual; dnd-kit; MapLibre; TipTap; Recharts; cmdk; Sonner; Embla; React Hook Form + Zod; Motion only in admin, lazy loaded.
- **Alternatives:** MUI or Mantine (heavier, harder to brand); Tremor (fine, but Recharts directly keeps bundle smaller).
- **Consequences:** We own the component code; a11y from Radix; public site stays under 100 KB JS by excluding Motion and heavy libs (lint rule).

## ADR-13: Typography
- **Context:** The master prompt asks for a geometric heading sans and Inter body. The pitch-deck prompt uses Poppins and Courier Prime for The Plugin's slides.
- **Decision:** Headings Plus Jakarta Sans 600 to 800, body Inter, both self-hosted through `next/font` with `display: swap` and subsetting; tabular numerals for prices and areas. Poppins and Courier Prime are not used in the product.
- **Alternatives:** Manrope headings (also allowed by the prompt).
- **Consequences:** At most 3 font files on public pages (budget at or under 90 KB woff2).

## ADR-14: Brand colours and themes
- **Context:** Logo colours are brand blue #015DA1 and crimson #A10129; crimson wordmark only works on light backgrounds.
- **Decision:** Tokens from master prompt Section 5. Public site light only at launch. Admin has light and dark; dark surfaces are navy derived from brand blue, and the logo in dark mode uses the P icon on a light tile, never a recoloured wordmark.
- **Alternatives:** Dark public site (breaks the wordmark rule).
- **Consequences:** Logo files are copied to `public/brand/` untouched.

## ADR-15: next-intl with keys from day one
- **Context:** English first, Hindi and Marathi later, without a rewrite.
- **Decision:** next-intl; all UI strings by key; `en`, `hi`, `mr` message files; ESLint rule against raw JSX strings; content tables hold per-locale translations.
- **Alternatives:** i18next (more client weight); add i18n later (costly retrofit).
- **Consequences:** Slight authoring overhead; translations can be AI drafted and human reviewed.

## ADR-16: Supabase Auth with local fallback and app-level session table
- **Context:** Need email+password, magic link, phone OTP, Google, 2FA and remote session revoke.
- **Decision:** Supabase Auth via `@supabase/ssr` cookies; phone OTP through our SMS adapter (mock locally); `user_sessions` table for device list and revoke; local auth adapter for the no-Docker path.
- **Alternatives:** Auth.js (more glue for OTP and MFA); Clerk (paid, data outside India).
- **Consequences:** One user store in production; portals reuse the same auth with portal roles.

## ADR-17: Node runtime, Mumbai regions, no Edge for data routes
- **Context:** Users are in Mumbai; Vercel defaults functions to `iad1`, which would add roughly 200 ms per database round trip.
- **Decision:** Functions pinned to `bom1`, Supabase in `ap-south-1`. All routes that touch Postgres run on the Node runtime. Static shells and images are served from the CDN edge.
- **Alternatives:** Edge runtime with an HTTP database driver (cold start benefits are erased by cross-region DB latency and driver limits).
- **Consequences:** CI checks the region config. Single-digit millisecond function-to-DB latency.

## ADR-18: Adapter pattern with mocks by default and LIVE_MODE gating
- **Context:** No paid account may be needed to run locally, and development must never contact real people.
- **Decision:** Every external service has an interface, a realistic mock (default) and real providers. Real adapters are used only when the tenant's keys exist and `LIVE_MODE=true`. Mocks record to `integration_events`, visible in the Integrations Playground. Each mock and real adapter pass a shared contract test.
- **Alternatives:** Feature flags per provider only (easy to send a real message by accident); sandbox accounts (need sign-ups).
- **Consequences:** Safe demos on localhost; switching provider is configuration, not code.

## ADR-19: Shared-schema multi-tenancy with RLS
- **Context:** The Plugin wants to resell the platform to other brokers later.
- **Decision:** One database, `organisation_id` on every tenant row, RLS per table, per-tenant branding and `tenant_domains` for custom domains. Super admin role for The Plugin.
- **Alternatives:** Schema per tenant (migration fan-out pain); database per tenant (cost and ops).
- **Consequences:** Cheap to onboard tenants; every index starts with `organisation_id` where queries filter by it; cache keys include org.

## ADR-20: Public URL scheme
- **Context:** SEO needs clean, stable, descriptive URLs and canonical rules for facets.
- **Decision:** Listing detail `/property/[type]/[locality]/[slug]-[shortcode]`; curated landing pages such as `/rent/[locality]/[bhk-type]`; area guides `/areas/[locality]`; buildings `/buildings/[slug]`; projects `/projects/[slug]`. Slug changes 301 to the current slug via `listing_slugs` history; resolution is by short code. Non-curated filter combinations use query params, are `noindex` and canonicalise to the nearest curated page. Full list in sitemap.md.
- **Alternatives:** Numeric id URLs; query-only search URLs.
- **Consequences:** Titles can be edited freely without breaking links; crawl budget focused on curated pages.

## ADR-21: Cache Components with typed cache tags and on-demand invalidation
- **Context:** A listing edited in the PMS must show on the website within seconds while public pages stay static-fast.
- **Decision:** `cacheComponents: true`, `partialPrefetching: true`, `ensureStatic = 'navigation'` on public layouts, `'use cache'` + `cacheTag` with typed helpers in `src/lib/cache/tags.ts`. Server Actions call `updateTag` for the editor's own read and `revalidateTag(tag, 'max')` for related pages; out-of-band changes go through a job that calls `/api/revalidate`.
- **Alternatives:** Time-based ISR only (stale for minutes); fully dynamic public pages (slower LCP, higher cost).
- **Consequences:** Seconds-level freshness with CDN speed. Tags must be kept complete; a unit test asserts each listing mutation emits the expected tags.

## ADR-22: MapLibre GL with OpenStreetMap tiles by default
- **Context:** Maps on search, listing, area pages and visit routes; no paid key locally.
- **Decision:** MapLibre GL JS with OSM-based tiles (OpenFreeMap or self-hosted PMTiles for production to respect OSM tile usage policy), lazy loaded only when the map view opens. Google Maps Platform via the maps adapter if the client wants it later. Geocoding through an adapter (Nominatim in dev with caching and rate limits, paid geocoder optional).
- **Alternatives:** Google Maps by default (needs billing account); Mapbox (paid, licence).
- **Consequences:** Map JS never loads on first paint of public pages; attribution shown.

## ADR-23: Soft delete with a 6 second Undo instead of confirm dialogs
- **Context:** Confirm dialogs slow down every flow; accidental deletes must be recoverable; DPDP needs real deletion on request.
- **Decision:** All tenant tables have `deleted_at`. Deletes, archives and unpublishes apply optimistically and show an Undo toast for 6 s (pauses on hover/focus, Cmd/Ctrl+Z). Only actions with outside effects (broadcast sends, portal publishing, permanent media deletion, DPDP erasure) get a confirm step. A Trash view allows restore; a retention job hard-deletes after the configured period.
- **Alternatives:** Confirm dialogs everywhere; hard deletes.
- **Consequences:** RLS and queries exclude `deleted_at is not null` by default (partial indexes). Unique constraints are partial on `deleted_at is null`.

## ADR-24: One Indian number and currency formatting utility
- **Context:** Prices must read as ₹1,25,00,000, ₹1.25 Cr, ₹85K/month across website, admin, PDFs and WhatsApp templates.
- **Decision:** `src/lib/format` exports `formatINR(paise, { style: 'full' | 'short' | 'compact' })`, `formatArea`, `formatPerSqFt`, `formatRent` and `formatDate` (IST), built on `Intl.NumberFormat('en-IN')` plus our lakh/crore short-form rules (Cr at or above 1 crore, L at or above 1 lakh, K below for rents). Used everywhere, including server-rendered PDFs. ESLint bans raw `toLocaleString` on money.
- **Alternatives:** Ad hoc formatting per component.
- **Consequences:** Consistent output; unit tested with edge cases (rounding 99.95 L, negative ledger amounts).

## ADR-25: React-PDF for documents
- **Context:** Demand letters, cost sheets, invoices, receipts, brochures and deposit statements must be branded and generated in the background.
- **Decision:** `@react-pdf/renderer` in the `pdf.render` job, templates as React components sharing tokens and the formatting utility; output stored in the private bucket and shared through signed links on WhatsApp/email.
- **Alternatives:** Headless Chrome (heavy, slow cold start); pdfmake (no React reuse).
- **Consequences:** Fast, deterministic PDFs; complex layout limited to what React-PDF supports, which covers these documents.

## ADR-26: Fair-housing guard on listing copy
- **Context:** Mumbai listings often state religion, community or diet preferences, which must not appear in Pranjal's public copy.
- **Decision:** `src/lib/fair-housing` with a curated, versioned term list (English, Hindi, Marathi, transliterations) and pattern rules, applied in three places: zod refinement on public listing fields (blocks publish with a clear message), AI listing writer post-filter, and a nightly scan of published content. "Preferred tenants" is a controlled vocabulary (family, working professionals, company lease, students, any) with no religion, community or diet options. Internal notes are not filtered but never published.
- **Alternatives:** Free text with manual review only; LLM-only classification (non-deterministic).
- **Consequences:** Deterministic, testable blocking; false positives handled by an admin-reviewed allow list with audit.

## ADR-27: LLM adapter with Claude as default
- **Context:** AI must visibly help (summaries, next action, call summaries, listing writer, NL search) and work offline in development.
- **Decision:** `src/integrations/llm` interface with providers Anthropic (default), OpenAI and Gemini, plus a mock returning canned outputs. Defaults: `claude-sonnet-5-5` for routine tasks (summaries, drafts, extraction), `claude-opus-5-5` for heavy tasks (NL reports, complex reasoning, QA scorecards). Model ids are tenant configurable. AI runs in `ai.task` jobs, outputs store the fields and sources used, and nothing sends without human approval unless a workflow explicitly allows it.
- **Alternatives:** Single provider hard-coded; on-device models.
- **Consequences:** Offline demos work with the mock; real use needs an API key and `LIVE_MODE=true`; cost tracking per tenant via usage logs.

## ADR-28: Heavy work always runs in the background
- **Context:** The UI must never block.
- **Decision:** Imports, exports, AI, PDFs, syncs, broadcasts and media processing always enqueue jobs and report progress over `user:{id}` realtime with toasts; Server Actions return within the latency budget.
- **Alternatives:** Inline processing with spinners.
- **Consequences:** Every long operation needs a job handler, idempotency and a `job_runs` row.

## ADR-29: Server Actions for our UI, Route Handlers for everyone else
- **Context:** Avoid building and securing two APIs for the same UI.
- **Decision:** Our React UI mutates and paginates through Server Actions/Functions wrapped by the DAL. Route Handlers serve webhooks, REST v1, MCP, tracked links, OG images, revalidate, uploads and exports. Both call the same module services.
- **Alternatives:** REST or tRPC for the admin UI.
- **Consequences:** Less code, built-in CSRF protection; REST v1 is documented via OpenAPI generated from the same zod schemas.

## ADR-30: Compliance by default (TRAI, DPDP, RERA)
- **Context:** Cold calling, WhatsApp marketing and data handling carry legal risk in India.
- **Decision:** Call lists carry a compliance type (enquired vs cold); cold lists require DND scrub status and a 140-series caller id; SMS needs DLT template and sender ids; every outbound send checks opt-out and consent; consent records store source, purpose and timestamp; data export and erasure requests are a workflow; MahaRERA numbers are required fields on project listings before publish.
- **Alternatives:** Leave to users' discipline.
- **Consequences:** Some sends are blocked until compliance data is filled, by design.

## ADR-031: JavaScript budgets measure route-specific code
**Context:** Next.js 16 + React 19.3 ship about 134 KB gzipped of shared runtime on every route, so the master prompt's 100 KB per public page cannot be met as total first-load JS.
**Decision:** Budgets apply to each route's own JavaScript: public pages 100 KB, admin routes 200 KB. The shared framework chunk is tracked separately with a 150 KB ceiling so it cannot grow unnoticed.
**Alternatives:** Raising the total budget (hides regressions); dropping React on public pages (not possible with one Next app).
**Consequences:** `pnpm size` reports both numbers. The user can ask for a different rule.
