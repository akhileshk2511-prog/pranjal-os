# Pranjal OS: Architecture

Status: Phase 1 draft, December 2026. Decisions referenced as ADR-nn live in [decisions.md](decisions.md). Locked choices come from [_locked-decisions.md](_locked-decisions.md). Speed facts come from [../research/ux-speed-motion.md](../research/ux-speed-motion.md).

## 1. System overview

```mermaid
flowchart LR
  subgraph Clients
    V[Website visitor<br/>mobile 4G]
    S[Staff: directors, agents,<br/>callers, front desk, accounts]
    P[Owner / tenant / partner<br/>portals]
    K[Walk-in kiosk tablet]
    AI[Claude via MCP]
  end

  subgraph Next["Next.js 16 app (Vercel bom1 / localhost:3000)"]
    SITE["(site) public website<br/>Cache Components, 'use cache'"]
    APP["(app) /app CRM PMS CMS<br/>RSC + TanStack Query"]
    PORTAL["(portal) /portal"]
    KIOSK["(kiosk) /kiosk"]
    API["/api route handlers<br/>webhooks, REST v1, MCP"]
    SA[Server Actions]
    DAL[Data access layer<br/>zod, RBAC, org tx, audit]
  end

  subgraph Data["Supabase (ap-south-1 / local)"]
    PG[(Postgres 16<br/>PostGIS, pg_trgm, RLS)]
    AUTH[Supabase Auth]
    STO[Storage]
    RT[Realtime Broadcast<br/>+ Presence]
  end

  W[pg-boss worker<br/>jobs, workflows, AI, PDFs]
  EXT[Adapters: telephony, WhatsApp,<br/>SMS, email, portals, ads, maps,<br/>LLM, e-sign, payments<br/>mock by default]

  V --> SITE
  S --> APP
  P --> PORTAL
  K --> KIOSK
  AI --> API
  SITE --> SA
  APP --> SA
  PORTAL --> SA
  KIOSK --> SA
  SA --> DAL
  API --> DAL
  DAL --> PG
  APP <-->|subscribe| RT
  PG -->|AFTER triggers<br/>realtime.send| RT
  DAL -->|enqueue| W
  W --> PG
  W --> EXT
  EXT -->|inbound webhooks| API
  SA --> AUTH
  SA --> STO
```

One Next.js application serves the public website, the admin app, the portals, the kiosk and all APIs (ADR-01). Postgres is the single source of truth. Every write goes through one data access layer, emits an audit row, and fans out through Realtime Broadcast and cache tag invalidation so the website, CRM, owner portal and reports never drift.

## 2. Stack and versions

| Layer | Choice | Version target (Dec 2026) |
|---|---|---|
| Runtime | Node.js | 22 LTS |
| Package manager | pnpm | 10.x |
| Framework | Next.js App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`, React Compiler on | 16.4.x |
| UI runtime | React (`<ViewTransition>` stable) | 19.3.x |
| Language | TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | 5.9+ |
| Database | PostgreSQL + PostGIS + pg_trgm + unaccent + pgcrypto | 16 (Supabase 17 where offered) |
| Platform | Supabase (Auth, Storage, Realtime) via CLI locally | CLI 2.x |
| ORM | Drizzle ORM + drizzle-kit | latest 0.4x / 1.x |
| Jobs | pg-boss | 10.x |
| Client data | TanStack Query (+ persist to IndexedDB), TanStack Table, TanStack Virtual | 5.x / 8.x / 3.x |
| Styling | Tailwind CSS v4, shadcn/ui, Radix primitives | 4.x |
| Interaction | cmdk, dnd-kit, Motion (`motion/react`, admin only), Sonner, Embla, vaul | current |
| Maps | MapLibre GL JS + OpenStreetMap raster/vector tiles (Google via adapter) | 5.x |
| Editor | TipTap | 3.x |
| Charts | Recharts | 3.x |
| Forms | React Hook Form + Zod (shared schemas) | 7.x / 4.x |
| PDFs | @react-pdf/renderer | 4.x |
| i18n | next-intl | 4.x |
| PWA | Serwist (`@serwist/next`) | 9.x |
| Tests | Vitest, Playwright + `@next/playwright` `instant()` | 3.x / 1.5x |
| Quality | ESLint (flat), Prettier, size-limit, Lighthouse CI | current |

Exact versions are pinned in `package.json` at M1 after `pnpm create next-app`; this table is the intent.

## 3. Folder structure

```
pranjal-os/
  brand-assets/                     original logos (never edited)
  public/
    brand/                          copied logos used by the app
    llms.txt                        generated at build
  docs/
    research/  plan/  adapters/  api/  guides/
  supabase/
    config.toml                     Supabase CLI config (local stack)
    seed.sql                        minimal SQL seed (extensions, roles)
  drizzle.config.ts
  next.config.ts
  serwist.config / src/app/sw.ts
  size-limit.json
  lighthouserc.json
  playwright.config.ts
  vitest.config.ts
  scripts/
    dev.ts                          orchestrates pnpm dev processes
    db-reset.ts  db-seed.ts  check-env.ts
  src/
    app/
      (site)/                       public website, light theme
        layout.tsx                  ensureStatic = 'navigation'
        page.tsx                    home
        buy/ rent/ commercial/ new-projects/
        property/[type]/[locality]/[slugCode]/page.tsx
        areas/[locality]/ buildings/[slug]/ projects/[slug]/
        blog/ guides/ about/ team/ contact/ reviews/ careers/
        sell-or-rent-your-property/ legal/[slug]/
        [...cmsPath]/page.tsx       CMS pages from the page builder
      (app)/app/                    admin, auth required
        layout.tsx                  shell: labelled nav, Cmd+K, notifications, quick add
        page.tsx                    role dashboard
        leads/ contacts/ pipeline/ tasks/ calendar/ calls/ inbox/
        listings/ properties/ buildings/ projects/ owners/
        leases/ deposits/ keys/ maintenance/
        deals/ bookings/ commissions/ invoices/ payments/
        campaigns/ workflows/ segments/ broadcasts/
        visits/ walk-ins/ partners/
        cms/ (pages, posts, areas, media, menus, redirects, forms)
        reports/ dashboards/
        settings/ (org, users, roles, pipelines, routing, fields, templates, integrations, audit)
        dev/ (integrations playground, perf panel)
      (portal)/portal/              owner, tenant, buyer, partner; OTP login
      (kiosk)/kiosk/                walk-in desk, full screen, PWA
      (auth)/                       login, magic link, OTP, invite accept
      api/
        webhooks/[provider]/route.ts
        v1/[...resource]/route.ts   public REST API (API keys)
        mcp/route.ts                MCP server (streamable HTTP)
        revalidate/route.ts         tag invalidation from DB triggers / jobs
        track/[token]/route.ts      tracked listing links, email opens
        og/listing/[code]/route.tsx OG images
      sitemap.ts  robots.ts  manifest.ts
    modules/
      leads/ contacts/ routing/ pipeline/ tasks/ calling/ messaging/
      visits/ walkins/ listings/ properties/ buildings/ projects/
      matching/ leases/ deposits/ deals/ bookings/ commissions/
      accounts/ partners/ portals/ campaigns/ automation/ cms/
      reports/ ai/ admin/ notifications/
        each module:
          schema.ts                 zod input/output schemas (client + server)
          queries.ts                read functions (DAL)
          actions.ts                'use server' mutations
          service.ts                pure domain logic, unit tested
          jobs.ts                   pg-boss handlers
          components/               module UI
          keys.ts                   TanStack Query keys
    db/
      schema/                       Drizzle tables per domain (one file each)
      rls/                          SQL policy files, applied as migrations
      migrations/                   drizzle-kit output + hand SQL
      seed/                         deterministic faker seed (fake numbers +91 90000 0XXXX)
      client.ts                     pooled client, withOrg() transaction helper
    integrations/
      telephony/ whatsapp/ sms/ email/ portals/ ads/ maps/ geocoding/
      storage/ esign/ kyc/ payments/ llm/ stt/ calendar/ realtime/ auth/
        each domain: types.ts (interface), mock.ts, <provider>.ts, index.ts (factory)
    components/
      ui/                           shadcn primitives (owned code)
      app/                          shell, data table, board, map, calendar, panels
      site/                         public site blocks
      brand/                        logo, P-spiral loader, empty states
    lib/
      auth/ rbac/ audit/ dal/ money/ format/ i18n/ realtime/ jobs/
      cache/ (tags.ts) search/ files/ fair-housing/ rate-limit/ perf/ env.ts
    messages/ en.json hi.json mr.json
  tests/
    unit/ e2e/ fixtures/
```

Rules: a module may import `lib`, `db`, `integrations` and other modules' `service.ts` or `queries.ts` only, never another module's components or actions. `src/integrations` never imports `src/modules`.

## 4. Route map by group

| Group | Base | Auth | Rendering | Notes |
|---|---|---|---|---|
| `(site)` | `/` | none | Cache Components, `'use cache'` + `cacheTag`, static shell from CDN, `ensureStatic = 'navigation'` | Light theme, zero Motion JS, under 100 KB JS per page. Full list in sitemap.md. |
| `(auth)` | `/login`, `/auth/*` | none | dynamic | Email+password, magic link, phone OTP (mock), Google. |
| `(app)` | `/app/*` | staff session | dynamic shell, RSC first paint, TanStack Query for volatile lists | Labelled nav, Cmd+K, detail panels via parallel routes `@panel` and intercepting routes so `/app/leads/L-10421` opens a panel over the list and is shareable. |
| `(portal)` | `/portal/*` | portal session (phone OTP) | dynamic, `'use cache: private'` | Owner, tenant/buyer, partner. Mobile first. |
| `(kiosk)` | `/kiosk` | device token (kiosk role) | dynamic, offline capable | Walk-in self registration, QR entry `/kiosk/q/[branch]`. |
| `api` | `/api/*` | per handler | Node runtime only | Webhooks (HMAC verified), REST v1 (API key), MCP (API key or OAuth), revalidate (internal secret), track (public, tokenised). |

## 5. Server Actions vs Route Handlers

- **Server Actions** for every mutation started by our own UI (forms, inline edits, drag on boards, kiosk submit, public enquiry forms). They get automatic CSRF protection (Origin check), progressive enhancement, typed inputs and `updateTag()` for read-your-own-writes.
- **Route Handlers** only when the caller is not our React UI: provider webhooks, public REST v1, MCP, tracked links, OG images, sitemap/robots, revalidate endpoint, file upload signing, CSV export streams.
- Reads in admin: RSC for first paint (layout + initial page of a list), then TanStack Query calls thin Server Functions (`queries` wrapped as actions in `modules/*/actions.ts` with `read` permission) for pagination, filters and refetch. No duplicate REST layer for our own UI.
- All handlers and actions are Node runtime (`runtime = 'nodejs'`); no Edge runtime for anything touching Postgres (ADR-17).

## 6. Data access layer

Every read and write goes through `src/lib/dal`. The order is fixed: authenticate, validate, authorise, run inside an org-scoped transaction, write audit, emit side effects after commit.

```ts
// src/lib/dal/action.ts (sketch)
import { z } from "zod";
import { db } from "@/db/client";
import { getSession } from "@/lib/auth";
import { assertCan, type Permission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { afterCommit } from "@/lib/dal/after-commit";

export function defineAction<I extends z.ZodTypeAny, O>(opts: {
  input: I;
  permission: Permission;              // e.g. { module: "leads", action: "edit" }
  audit?: { entity: string; verb: "create" | "update" | "delete" | "export" | "view_sensitive" };
  run: (ctx: ActionCtx, input: z.infer<I>) => Promise<O>;
}) {
  return async (raw: unknown): Promise<Result<O>> => {
    const session = await getSession();               // 401 if missing
    const input = opts.input.parse(raw);              // 422 with field errors
    await assertCan(session, opts.permission, input); // 403, includes scope check
    return db.transaction(async (tx) => {
      // RLS: policies read these settings via current_setting('app.org_id')
      await tx.execute(sql`select set_config('app.org_id', ${session.orgId}, true),
                                  set_config('app.user_id', ${session.userId}, true),
                                  set_config('app.scope', ${session.scope}, true)`);
      const ctx = { tx, session, after: afterCommit() };
      const out = await opts.run(ctx, input);
      if (opts.audit) await writeAudit(tx, session, opts.audit, input, out);
      return out;
    }).then(async (out) => { await ctxAfterCommitFlush(); return ok(out); });
  };
}
```

- The app connects as a non-superuser role `app_user` that does NOT bypass RLS. Policies are `organisation_id = current_setting('app.org_id')::uuid` plus scope predicates (own/team/branch) on scoped tables. A separate `app_admin` role (migrations, seed, jobs that span tenants) is never used by request code.
- `afterCommit` collects side effects (enqueue job, `updateTag`, `revalidateTag`, Realtime is trigger driven) and runs them only after commit so a rolled back write never leaks.
- Lists: keyset pagination on `(sort_key, id)`; every list query has a matching composite index; joins are explicit `select` shapes, no lazy relations, so no N+1.
- Zod schemas in `modules/*/schema.ts` are imported by the client form (React Hook Form resolver) and the action, one source of truth.

## 7. Auth and sessions

- **Primary:** Supabase Auth. Staff: email + password, magic link, Google OAuth, optional TOTP 2FA (Supabase MFA). Portals and kiosk: phone OTP through the SMS adapter (mock prints the code to the dev console and the Integrations Playground).
- **Session:** Supabase SSR cookies (`@supabase/ssr`), refreshed in `proxy.ts` (Next 16 middleware). The app resolves `session = { userId, orgId, branchId, teamIds, roleIds, scope, permissions hash }` once per request and caches it in React `cache()`.
- **Session management:** `user_sessions` table mirrors active sessions (device, IP, last seen) for the "Sessions" settings page with remote revoke (calls Supabase admin sign out + marks row revoked; `proxy.ts` rejects revoked session ids).
- **Fallback (no Docker):** `src/integrations/auth/local.ts` implements the same `AuthAdapter` with argon2 password hashes in `auth_local_users`, signed httpOnly cookie sessions (`iron-session` style, 7 days sliding), and mock OTP. Selected by `AUTH_DRIVER=local`.
- Demo users per role are seeded (password in `.env.example` comments and the seed file, never in chat or UI).

## 8. RBAC model

- **Roles (seeded, editable):** super_admin (The Plugin, cross-tenant), director, sales_manager, agent, caller, front_desk, accounts, content_editor, partner, owner, tenant, buyer, kiosk_device.
- **Permission matrix:** `role_permissions(role_id, module, action, scope)` where `action in (view, create, edit, delete, export, approve)` and `scope in (own, team, branch, all)`. Modules map 1:1 to `src/modules/*`.
- **Field rules:** `role_field_rules(role_id, entity, field, mode)` with `mode in (hidden, masked, read, write)`. Examples: caller sees `contacts.phone` masked (`+91 90000 0X•••`) and calls through the telephony adapter's masked bridge; partner sees owner phone hidden; content_editor has no CRM modules at all.
- **Scope resolution:** own = `owner_id = me or me in collaborators`; team = owner in my teams; branch = row `branch_id` in my branches; all = org. Enforced twice: in `assertCan` (fast fail, clear error) and in RLS (defence in depth).
- **Masking happens in the DAL serialiser**, not in components, so exports, API and MCP get the same view.
- **Approval chains:** `approval_rules` (entity, condition, approver role) for discounts, bookings, deletions and exports above a row threshold; actions return `pending_approval` and enqueue a notification.

## 9. Audit log

- `audit_logs(id, organisation_id, actor_user_id, actor_type [user, api_key, system, mcp], entity, entity_id, verb, changes jsonb (before/after diff of changed fields, masked fields stored as "[masked]"), ip, user_agent, request_id, created_at)`. Append only: `app_user` has INSERT and SELECT, no UPDATE or DELETE.
- Written in the same transaction as the change (section 6). Viewing a masked field unmasked ("Reveal number") writes `view_sensitive`. Every export writes `export` with row count and filter.
- Monthly range partitions; BRIN index on `created_at`, btree on `(organisation_id, entity, entity_id)`. Searchable UI at Settings > Audit log.

## 10. Background jobs (pg-boss)

Worker process `pnpm worker` (started by `pnpm dev`). Jobs are idempotent with `singletonKey` where natural.

| Queue | Purpose |
|---|---|
| `lead.ingest` | Normalise inbound lead (portal, Meta, Google, form), dedupe, create or re-engage |
| `lead.route` | Run routing rules, assign owner, start SLA timer |
| `lead.sla` | Delayed check at SLA deadline, escalate (notify, reassign, fallback WhatsApp) |
| `lead.ack` | Instant WhatsApp/SMS acknowledgement and optional Insta call |
| `match.listing` / `match.requirement` | Recompute matches when a listing or requirement changes; alerts to saved searches |
| `notify.send` | In-app, push, email, WhatsApp notifications |
| `reminder.tick` | Cron every minute: due tasks, visit reminders, callbacks |
| `digest.daily` | Cron 08:00 IST: per-agent morning digest |
| `lease.renewal` | Cron daily: 90/60/30 day renewal reminders, escalation calc |
| `deposit.statement` | Deposit ledger statements and refund proof sharing |
| `msg.send` / `msg.broadcast` | Outbound WhatsApp/SMS/email with throttling and opt-out checks |
| `call.post` | Fetch recording, STT, AI summary, requirement extraction, QA score |
| `ai.task` | Lead summary, next best action, listing writer, NL report |
| `import.run` / `export.run` | CSV/XLSX import with mapping, exports with progress |
| `pdf.render` | Demand letters, cost sheets, invoices, receipts |
| `media.process` | Image variants, blurhash, watermark, EXIF strip |
| `workflow.run` | Automation canvas runs, waits implemented as delayed jobs |
| `ads.conversion` / `ads.audience` | Meta CAPI, Google offline conversions, audience sync |
| `portal.syndicate` | Portal feed export |
| `report.scheduled` | Scheduled report email/WhatsApp |
| `cache.revalidate` | Fan out `revalidateTag` calls via `/api/revalidate` |
| `webhook.deliver` | Outbound webhooks with retries and signing |

Job progress is written to `job_runs` and broadcast on `user:{id}` so the client shows progress toasts.

## 11. Realtime

- **Transport:** Supabase Realtime **Broadcast from Database** on private channels authorised by RLS on `realtime.messages` (ADR-08). AFTER INSERT/UPDATE triggers on hot tables call `realtime.send(payload, event, topic, private => true)` with a slim payload (`id`, changed columns, `updated_at`, `actor_id`).
- **Topics:**
  - `org:{orgId}:leads` (created, assigned, stage_changed, updated)
  - `org:{orgId}:board:{pipelineId}` (card moves with actor for "X moved Y" toasts)
  - `org:{orgId}:listings` (status, price, publication)
  - `org:{orgId}:units:{projectId}` (unit status, hold timers)
  - `org:{orgId}:inbox` (new message, assignment)
  - `org:{orgId}:calls` (wallboard)
  - `lead:{leadId}` (timeline events for an open panel)
  - `user:{userId}` (notifications, job progress, assignment toasts)
  - `owner:{contactId}` (owner portal: enquiries, visits on their listings)
- **Presence:** Realtime Presence on `presence:board:{pipelineId}`, `presence:unit-grid:{projectId}`, `presence:lead:{leadId}` (avatars, "3 viewing").
- **Client:** one channel manager in `src/lib/realtime`; events patch TanStack Query caches by id (`setQueryData`) rather than refetching; dedupe on `id + updated_at` so the actor's optimistic change does not flicker. On reconnect, the client asks `changes_since(cursor)` (each tenant table has `updated_at` and an org-level monotonic `change_seq` from a sequence) to catch up.
- **Fallback (no Supabase):** `realtime/sse.ts` adapter: Postgres `LISTEN/NOTIFY` in a Node route handler streaming Server-Sent Events, same topic names and payloads.

**Enquiry to board in under 2 s (target), step by step:**
1. Visitor submits "Schedule a visit" on a listing page. Server Action `site.enquire` runs in `bom1` (about 30 to 60 ms from Mumbai over Vercel's network).
2. Action validates (zod), rate limits, runs fair dedupe (`phone_e164` unique index lookup + trigram name), inserts `leads` + `activities` + `utm_touches` in one transaction (target under 40 ms DB time).
3. Routing runs inline for the simple case (rules cached per org in memory, under 5 ms) so `owner_id` is set in the same transaction; complex cases enqueue `lead.route`.
4. Commit. Triggers fire `realtime.send` to `org:{id}:leads`, `board:{pipeline}` and `user:{ownerId}` (Broadcast p95 about 130 ms).
5. The visitor gets the success state immediately; `lead.ack` job sends WhatsApp acknowledgement (mock in dev).
6. Agent and manager clients receive the event, patch the board and list caches, show "New lead from website: 2 BHK Lokhandwala" toast with a time-to-assign chip. End to end budget: about 300 to 600 ms typical, 2 s worst case.

## 12. Caching, ISR and PPR for the public site

- `cacheComponents: true` + `partialPrefetching: true`. Public layouts export `ensureStatic = 'navigation'`; the build fails if a component reads cookies or headers outside a Suspense boundary.
- Data functions use `'use cache'` with `cacheLife('days')` and tags. Dynamic islands (saved-heart state, "viewed recently") are client components that hydrate after paint.
- **Tag naming scheme** (`src/lib/cache/tags.ts`, typed helpers, never raw strings):

| Tag | Used by |
|---|---|
| `org:{orgId}:site` | global settings, nav, footer |
| `listing:{listingId}` | listing detail, OG image |
| `listings:search:{purpose}` | search result pages per purpose (buy, rent, commercial, projects) |
| `locality:{slug}` | area guide, locality landing pages, sub-area counts |
| `building:{slug}` | building/society page |
| `project:{slug}` | project page, unit availability (read only) |
| `page:{pageId}` | CMS page |
| `post:{slug}` and `posts` | blog |
| `reviews` | review strip |
| `sitemap:{kind}` | sitemap segments |

- **On-demand invalidation from PMS edits:** the listing Server Action calls `updateTag('listing:{id}')` (editor sees their change in the same round trip) and queues `revalidateTag(tag, 'max')` for `locality:{slug}`, `building:{slug}`, `listings:search:{purpose}` and `sitemap:listings` via `afterCommit`. Changes not made through our actions (bulk import, job, SQL) go through `cache.revalidate` job which POSTs to `/api/revalidate` with an internal HMAC secret. Target: change visible on the website within a few seconds.
- Unpublished or off-market listings return 410 with links to similar listings; the slug is kept for 301s when titles change (`listing_slugs` history table).
- Admin uses `'use cache: remote'` for reference data (localities, amenities, building master, settings) and `'use cache: private'` for per-user data (my tasks count, my settings); volatile lists are client fetched.
- `navigation()` defers secondary panels (activity history, related listings) so they are not part of prefetch.

## 13. Client cache strategy (admin)

- **Query keys** per module in `modules/*/keys.ts`: `['leads', 'list', viewId, filtersHash]`, `['leads', 'detail', id]`, `['leads', 'timeline', id, filter]`, `['listings', 'matches', id]`, `['board', pipelineId]`. Lists store ids + rows; detail caches are seeded from list rows (`initialData`) so a panel opens from cache in under 100 ms.
- `staleTime` 30 s for lists, 5 min for reference data; `gcTime` 30 min; persisted to IndexedDB (`@tanstack/query-persist-client` with `idb-keyval`), keyed by user and build id, so a reload paints from cache instantly.
- **Optimistic mutations:** `onMutate` snapshot and patch, `onError` rollback + error toast, `onSuccess` reconcile with server row, `onSettled` invalidate only affected keys. Destructive actions are soft deletes with a 6 s Undo toast (Cmd/Ctrl+Z) instead of a confirm dialog (ADR-23).
- **Prefetch:** hover/focus/touch intent on rows and cards prefetches the detail query (and route via `<Link prefetch>` intent). Next/previous record prefetched when a panel opens (J/K). Viewport prefetch only for the small fixed nav.
- Lists are virtualised (TanStack Virtual) with fixed row heights to avoid layout shift.

## 14. File storage and image pipeline

1. Client requests a signed upload URL (`storage.createUpload`), uploads directly to storage (Supabase Storage locally, S3 or R2 via adapter). Large files resumable (tus).
2. `media` row created with status `processing`; `media.process` job: validates MIME by magic bytes, strips EXIF (incl. GPS), generates blurhash/thumbhash, dominant colour, width/height, variants at 400/800/1200/1600/2000 w in AVIF and WebP, optional watermark (P icon, bottom right, 8 percent opacity) on public variants only, AI caption and room tag hook.
3. Public pages use `next/image` with a custom loader pointing at variants (`images.qualities: [50, 70, 85]`), blur placeholder from stored hash, explicit width/height (CLS), one `preload` + `fetchPriority="high"` hero per page.
4. Private documents (KYC, agreements, deposit proofs) live in a private bucket; access only via short-lived signed URLs issued by the DAL after RBAC check, with an audit `view_sensitive` row.
- **Fallback:** `storage/local.ts` writes to `./.data/storage`, serves through `/api/files/[...key]` with the same signed URL contract.

## 15. Search

- Postgres FTS: generated `tsvector` columns (`search_doc`) on leads, contacts, listings, buildings, projects, posts, using `simple` + `unaccent` config (mixed English/Hindi names). GIN indexes.
- `pg_trgm` GIN indexes on `contacts.full_name`, `phone_digits`, `buildings.name`, `localities.name` for fuzzy and as-you-type dedupe ("View existing lead").
- Command palette search: one Server Function fans out to per-entity queries in parallel with `limit 5` each, target under 200 ms; recent items served from local cache immediately.
- Geo: PostGIS `geography(Point, 4326)` on properties, buildings, localities (polygons where available); `ST_DWithin` for "within 2 km" matching and map bounds queries with GiST index. **Fallback without PostGIS:** lat/lng numeric columns + bounding box btree index + haversine in SQL; the geo helper in `src/lib/search/geo.ts` picks the implementation from a startup capability check. Matching engine reasons ("2 km from preferred area") work in both.
- Meilisearch adapter optional later for typo tolerance on the public site.

## 16. Adapters

Every external service sits behind `src/integrations/<domain>` with: `types.ts` (interface), `mock.ts` (default, realistic fake behaviour, writes to `integration_events` so the Playground shows them), one file per real provider, and `index.ts` factory. A real adapter is used only if its env keys exist AND `LIVE_MODE=true` (ADR-18); otherwise the factory returns the mock and logs once.

```ts
// src/integrations/telephony/types.ts
export interface TelephonyAdapter {
  readonly provider: "mock" | "acefone" | "exotel" | "myoperator" | "tata_smartflo" | "knowlarity" | "mcube" | "twilio" | "sip";
  clickToCall(input: { agentNumber: string; customerNumber: string; callerId?: string; masked: boolean; ref: { leadId: string; callId: string } }): Promise<{ providerCallId: string }>;
  hangup(providerCallId: string): Promise<void>;
  provisionTrackingNumber(input: { campaignId: string; region: "MH" }): Promise<{ number: string; providerRef: string }>;
  fetchRecording(providerCallId: string): Promise<{ url: string; durationSec: number } | null>;
  parseWebhook(req: Request): Promise<TelephonyEvent[]>;   // verifies signature, normalises events
  capabilities(): { webrtc: boolean; powerDialer: boolean; masking: boolean };
}

// src/integrations/telephony/index.ts
export function telephony(org: OrgIntegrationConfig): TelephonyAdapter {
  const cfg = org.telephony;
  if (env.LIVE_MODE && cfg?.provider && cfg.provider !== "mock" && hasKeys(cfg)) return realAdapters[cfg.provider](cfg);
  return mockTelephony;   // simulates ringing, connect, durations, recordings
}
```

Domains: telephony, whatsapp, sms, email, portals (inbound parsers + outbound formatters), ads (meta, google), maps, geocoding, storage, esign, kyc, payments, llm, stt, calendar, realtime, auth. Credentials per tenant are stored encrypted (`pgcrypto` with a key from env) in `integration_accounts`. Inbound webhooks: `/api/webhooks/[provider]` verifies HMAC or provider signature, writes the raw payload to `integration_events`, enqueues `lead.ingest` or the relevant job, returns 200 fast.

**Integrations Playground** (`/app/dev/integrations`, dev and super_admin only): buttons to fire a fake 99acres lead, Meta lead, Google lead, inbound call, missed call, WhatsApp reply, portal email, Razorpay payment; shows the resulting events and links to created records.

## 17. Public REST API v1, webhooks, OpenAPI

- `/api/v1/*` resources: leads, contacts, listings, visits, tasks, deals, leases, webhooks, forms. JSON, cursor pagination, `Idempotency-Key` header on POST.
- **API keys:** `api_keys(id, organisation_id, name, prefix, hash (sha256), scopes[], last_used_at, expires_at, revoked_at)`. Shown once at creation. Requests authenticate as an `api_key` actor with the key's scopes mapped onto the same RBAC checks and audit.
- **Outbound webhooks:** `webhook_endpoints` with event filters; `webhook.deliver` job signs payload (`X-Pranjal-Signature: t=..,v1=hmac`) and retries with backoff for 24 h; delivery log in settings.
- **OpenAPI:** generated from the same zod schemas (`zod-openapi`) to `/api/v1/openapi.json` and `docs/api/openapi.yaml`; Zapier, Pabbly and Make connect with an API key.
- Embeddable form snippet: `<script src="/embed/form.js" data-form="...">` posts to `/api/v1/forms/{id}/submissions` with origin allow list and rate limit.

## 18. MCP server

- `/api/mcp` implements the Model Context Protocol over streamable HTTP using the official TypeScript SDK. Auth: API key with `mcp` scope (OAuth later).
- **Read tools:** search_leads, get_lead, get_timeline, search_listings, get_listing, find_matches, list_tasks, get_report, nl_query (read only SQL over safe views).
- **Safe write tools:** create_lead, add_note, create_task, schedule_visit, update_lead_stage, draft_whatsapp (draft only, never sends). Every call runs through the DAL with RBAC, masking and audit (`actor_type = mcp`). Sending messages or deleting is not exposed.

## 19. Multi-tenancy and domain mapping

- Shared schema, `organisation_id` on every tenant row, RLS everywhere (ADR-19). `organisations` holds branding (logo media ids, colours within contrast rules, fonts), locale defaults, RERA numbers, offices.
- `tenant_domains(organisation_id, host, kind [site, app], verified_at)`. `proxy.ts` resolves `host` to organisation for the public site (with an in-memory LRU and `'use cache: remote'`), sets a request header consumed by cached functions as an explicit argument (so cache keys include org). Localhost and `*.localhost` map to the demo org.
- Super admin (The Plugin) has a tenant switcher and onboarding wizard (create org, branding, domain, import data).

## 20. i18n

- next-intl with `en` default, `hi` and `mr` message files from day one; all UI strings by key (ESLint rule bans raw string literals in JSX under `src/app` and `src/components`, with an allow list).
- Public site: locale prefix only for non-default (`/hi/...`, `/mr/...`) once content exists; `hreflang` alternates in metadata; content tables carry `locale` or translation rows for CMS pages, area guides and listing descriptions.
- Number and currency formatting through `src/lib/format` (Indian grouping, lakh/crore short forms), never ad hoc `toLocaleString` (ADR-24).

## 21. PWA and offline

- Serwist service worker for `/app` (agents' field use), `/kiosk` and `/portal`. Precache the app shell, runtime cache GET data with stale-while-revalidate, never cache `/api/webhooks` or auth.
- **Offline queue:** mutations that are safe offline (create lead, walk-in registration, visit check-in with GPS and photo, visit feedback, notes, call log) are wrapped by `offlineMutation()`: stored in IndexedDB with a client-generated UUIDv7 and idempotency key, replayed in order on reconnect, server dedupes by id. UI shows a "Saved offline, will sync" chip.
- Web Push (VAPID) for reminders and new-lead alerts; installable manifest per tenant brand.

## 22. Observability and dev perf panel

- **Dev perf panel** (`/app` overlay, toggled with `Ctrl+Shift+P`, dev and super_admin only): last route transition times, server action timings, per-query timings (Drizzle logger with `performance.now()` per statement, flags anything over 50 ms in red), Web Vitals (`web-vitals` attribution), realtime event lag (server timestamp vs receipt), bundle size of current route.
- **Production:** Vercel Observability + Speed Insights (RUM p75 per route), structured JSON logs with `request_id`, Sentry-compatible error adapter (off by default), `pg_stat_statements` review, Supabase advisors in CI.
- `slow_query_log` table in dev for queries over 50 ms on seed data, surfaced in the panel.

## 23. Testing strategy

- **Unit (Vitest):** pure services (routing rules, matching scores and reasons, dedupe, commission splits, cost sheets, stamp duty, EMI, lease escalation, deposit ledger balance, fair-housing filter, Indian number formatting, portal email parsers).
- **Integration (Vitest + real Postgres):** DAL actions against a migrated test database per worker (template database clone), RLS tests that prove a user of org A cannot read org B and scope rules hold, audit rows written.
- **E2E (Playwright):** each milestone's critical path (for example: website enquiry appears on the agent's board within 2 s; caller works a queue; book a unit end to end). `instant()` tests for the top 10 navigations. Traces kept on failure.
- **Accessibility:** `@axe-core/playwright` on every key screen; Lighthouse a11y at least 95.
- **Contract tests** for adapters: each real adapter and its mock pass the same test suite against recorded fixtures.
- Seed-based fixtures: `pnpm db:seed --profile test` gives deterministic data.

## 24. CI scripts and budget enforcement

`package.json` scripts: `dev`, `worker`, `build`, `start`, `lint`, `typecheck`, `test`, `test:e2e`, `test:a11y`, `db:generate`, `db:migrate`, `db:reset`, `db:seed`, `size`, `lhci`, `check:em-dash` (fails on em or en dashes in UI copy and message files), `check:env`.

Pipeline per PR: install, typecheck, lint, unit + integration tests (Postgres service), build, size-limit, Playwright (incl. `instant()` and a11y), Lighthouse CI on five templates (home, search, listing detail, area guide, app login), migration lint and Supabase advisors.

| Budget (from master prompt) | Enforced by |
|---|---|
| Public JS per page at or under 100 KB gzipped | size-limit per public entry; ESLint bans `motion/react` and heavy libs under `(site)` |
| Admin JS per route at or under 200 KB gzipped | size-limit per admin route group |
| Public LCP under 2.0 s on 4G mobile, CLS under 0.05, INP under 150 ms | Lighthouse CI assertions (lab) + RUM review |
| Admin route transition under 150 ms perceived, panel open under 100 ms from cache | `instant()` tests + Playwright timing assertions |
| Search results under 200 ms | Playwright timing on palette and list search with seed data |
| No query over 50 ms on seed data | Integration test runs `EXPLAIN ANALYZE` on the registered list queries and fails over 50 ms; perf panel in dev |
| 10,000 lead list at 60 fps | Playwright scroll trace with frame timing on a 10k seed profile |

## 25. Local development

- `pnpm dev` runs `scripts/dev.ts`, which starts with `concurrently`: (1) `supabase start` if Docker is available, otherwise checks a local Postgres at `DATABASE_URL` and switches drivers (`AUTH_DRIVER=local`, `STORAGE_DRIVER=local`, `REALTIME_DRIVER=sse`); (2) `next dev --turbopack` on `http://localhost:3000`; (3) `pnpm worker` (pg-boss); (4) a mail catcher view (Supabase Inbucket, or the mock email adapter's `/app/dev/outbox` in fallback).
- `pnpm db:reset && pnpm db:seed`: drop and recreate the database, enable extensions (PostGIS when present), run Drizzle migrations and RLS SQL, then seed: org Pranjal Properties, directors Meghna and Roshan, 3 fake agents, 5 fake callers, 25 buildings, 120 listings, 40 leases, 600 leads with timelines, 2 projects with tower grids, 6 area guides, 8 posts. All fake numbers +91 90000 0XXXX and `example.com` emails.
- **This container right now:** Docker CLI exists but no daemon, and local Postgres 16 has pg_trgm but not PostGIS. M1 tries to start the Docker daemon; if that fails we run the documented fallback (local Postgres, local auth, local storage, SSE realtime, no PostGIS geo path) and install `postgresql-16-postgis-3` from apt if the network allows. The fallback is a first-class path, tested in CI as a second job.
- README promises setup in 5 commands: `pnpm i`, `cp .env.example .env.local`, `pnpm db:reset`, `pnpm db:seed`, `pnpm dev`.

## 26. Deployment

- **Vercel** project with function region `bom1` pinned in `vercel.json` (CI check that it is set), Node runtime, Fluid compute. Preview deployments per PR.
- **Supabase** project in `ap-south-1` (Mumbai), Pro plan for 10k realtime connections and PITR backups. Data residency in India noted for DPDP.
- Worker: pg-boss worker runs as a long-lived process (Railway, Fly.io in Mumbai, or a small VPS in Mumbai) or as Vercel Cron-triggered batches for low volume; decision at M16 with costs shown before any paid service.
- Domains: client domain on Vercel, `app.` subdomain optional; tenant domains via `tenant_domains`.
- Backups: Supabase PITR + nightly logical dump to R2/S3; restore drill documented. Soft delete with restore in UI.
- Go-live checklist in `docs/guides/deploy.md` (M16): env keys, `LIVE_MODE=true` only after adapter verification, DLT templates, 140-series caller id, DNS, Search Console, consent banner.

## 27. Security

- OWASP Top 10: parameterised queries only (Drizzle), zod validation at every boundary, output encoding by React, strict CSP with nonces, `frame-ancestors 'none'` (kiosk excepted for its own origin), HSTS, secure httpOnly SameSite cookies, CSRF via Server Action origin checks, SSRF guard on outbound webhooks (deny private IP ranges), file upload MIME sniffing and size caps, dependency audit in CI.
- **Rate limiting:** token bucket in Postgres (`rate_limits` unlogged table) or Upstash adapter: public forms 5 per minute per IP+phone, OTP 3 per 10 minutes per phone, login 10 per 15 minutes per IP, API keys per-key quotas, webhooks per provider. Honeypot + time-to-submit check on public forms (no CAPTCHA by default).
- **Secrets** only in env (`src/lib/env.ts` validates with zod at boot; never sent to the client except `NEXT_PUBLIC_*`); tenant integration credentials encrypted at rest; API keys stored hashed.
- **Data protection (DPDP):** consent records with source, purpose and timestamp; data export and deletion requests workflow; retention jobs; DND and opt-out lists checked by every outbound send; TRAI flags on call lists.
- RLS on every table, with automated tests; `app_user` cannot bypass RLS; audit log append only.
- Never contact real people from development: all adapters mock unless `LIVE_MODE=true` and keys present; seed data uses reserved fake numbers.
