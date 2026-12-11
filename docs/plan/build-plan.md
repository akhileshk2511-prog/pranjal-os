# Build plan: fragments, lanes and critical path

Every milestone is split into fragments of 1 to 3 hours. Each fragment has a goal, the files it owns, its dependencies and an acceptance test. One fragment equals one commit (`feat(m2): F2.3 listing media upload`).

**Lanes** (for parallel agents; one agent per lane per batch, no two agents on the same files):
- **DB**: schema, migrations, RLS, seed, queries (`src/db`, `src/modules/*/queries.ts`)
- **API**: server actions, route handlers, jobs (`src/modules/*/actions.ts`, `src/app/api`, `src/lib/jobs`)
- **UI**: admin screens and components (`src/app/(app)`, `src/modules/*/components`, `src/components`)
- **SITE**: public website (`src/app/(site)`, `src/modules/site`)
- **INT**: adapters and mocks (`src/integrations`)
- **QA**: tests, budgets, CI (`tests/`, `.github`, `lighthouserc`, `size-limit`)

**★ = critical path.** After each parallel batch: merge, `pnpm typecheck && pnpm lint && pnpm test && pnpm e2e`, fix, then commit.

Estimated total: about 190 fragments, roughly 330 to 420 hours of agent build time. Wall-clock is lower with 3 to 5 lanes in parallel.

---

## M0 Research and plan (done when you say "go")
| ID | Fragment | Acceptance |
|---|---|---|
| F0.1 | Research files in `docs/research/` | websites, crm-pms-ux, ux-speed-motion exist |
| F0.2 | Plan files in `docs/plan/` + schema v1 | PRD, architecture, data-model, sitemap, design-system, build-plan, decisions exist; `tsc` and `drizzle-kit check` pass (done) |

## M1 Foundation ★
| ID | Lane | Fragment | Files | Deps | Acceptance |
|---|---|---|---|---|---|
| F1.1 ★ | API | Next.js 16 app scaffold, pnpm scripts, TS strict, ESLint, Prettier, git init | `package.json`, `next.config.ts`, `src/app` | F0.2 | `pnpm dev` serves `/` on :3000; `pnpm typecheck` clean |
| F1.2 ★ | DB | Local DB bring-up: try Supabase CLI + Docker, else local Postgres 16 + PostGIS via apt, else no-PostGIS fallback; `pnpm db:reset` | `scripts/db/*`, `supabase/` | F1.1 | `pnpm db:reset` applies migrations 0000 to 0003 on a clean DB |
| F1.3 ★ | DB | RLS for every tenant table (generated SQL), `public_site` views, org-scoped tx helper `withOrg()` | `src/db/migrations/0004_rls.sql`, `src/db/client.ts` | F1.2 | test: user of org A cannot read org B rows; anonymous can read only `public_site` views |
| F1.4 ★ | API | Auth adapter (Supabase Auth or local cookie sessions), login, magic link mock, phone OTP mock, logout, session revoke | `src/lib/auth`, `src/integrations/auth` | F1.3 | e2e: each demo role logs in and out |
| F1.5 ★ | API | RBAC: roles, permission matrix, scopes own/team/branch/all, field masking, `authorize()` | `src/lib/rbac` | F1.4 | unit: caller sees masked phone; agent scope = own |
| F1.6 ★ | API | Data access layer `action()` wrapper: zod validate, authorize, org tx, audit write, tag invalidation | `src/lib/action.ts`, `src/lib/audit` | F1.5 | unit: action without permission throws and writes nothing; audit row on success |
| F1.7 | UI | Design tokens (Tailwind v4 @theme), fonts, shadcn base, brand assets in `/public/brand`, dark mode | `src/styles`, `src/components/ui` | F1.1 | token page `/app/dev/tokens` renders all tokens |
| F1.8 ★ | UI | App shell: labelled collapsible sidebar, top bar, global search, notifications bell, quick-add, user menu, mobile nav | `src/app/(app)/layout.tsx`, `src/components/shell` | F1.7, F1.4 | shell renders for each role with role-correct nav |
| F1.9 | UI | Command palette (cmdk) with nav + action registry and shortcut system (G then X, ?, J/K) | `src/components/command`, `src/lib/shortcuts` | F1.8 | e2e: Cmd+K opens, "new lead" runs |
| F1.10 | UI | Admin: organisation, branches, teams, users, roles matrix screens | `src/app/(app)/settings/*` | F1.6, F1.8 | director creates a team and user; audit shows it |
| F1.11 | UI | Audit log viewer with filters | `src/app/(app)/settings/audit` | F1.6 | search by user and entity works |
| F1.12 | API | Jobs: pg-boss worker, `pnpm dev` runs Next + worker via concurrently; realtime adapter (Broadcast or SSE) with a ping demo | `src/lib/jobs`, `src/lib/realtime`, `worker.ts` | F1.2 | e2e: job enqueued from UI, toast arrives via realtime under 2 s |
| F1.13 ★ | DB | Seed framework + org, users per role, demo passwords in `.env.example` | `src/db/seed/*` | F1.3 | `pnpm db:reset && pnpm db:seed` under 60 s |
| F1.14 | QA | Vitest, Playwright, Lighthouse CI on shell, size-limit, dev perf panel, i18n (next-intl en/hi/mr skeleton) | `tests/`, `src/lib/perf`, `messages/` | F1.8 | Lighthouse a11y 95+ on shell; CI script green |

## M2 PMS core ★
| ID | Lane | Fragment | Deps | Acceptance |
|---|---|---|---|---|
| F2.1 ★ | DB | Seed: 25 buildings, micro-markets, amenities, owners/landlords, 120 listings with labelled placeholder photos | F1.13 | counts match; photos load |
| F2.2 ★ | API | Building, Property, Listing actions + queries (all fields, area conversions, status machine, short codes) | F1.6 | unit: carpet to built-up conversion; status transitions validated |
| F2.3 ★ | UI | Listing create/edit form (sections, autosave, inline validation, fair-housing guard on copy) | F2.2 | e2e: create listing with all required fields under 2 min |
| F2.4 ★ | INT+UI | Storage adapter + media upload (drag, reorder, cover, room tags, blur placeholder, EXIF strip, watermark job) | F2.3 | e2e: upload 10 photos, reorder, set cover |
| F2.5 | UI | Listings Table view (TanStack Table + Virtual), filter chips, saved views, bulk actions, export CSV/XLSX | F2.2 | 10k rows scroll at 60 fps; export downloads |
| F2.6 | UI | Board (by status, dnd-kit) and Map view (MapLibre + OSM, clustering) | F2.5 | drag card changes status optimistically with undo |
| F2.7 | UI | Listing detail panel with tabs (Overview, Media, Owner, Matches, Activity, Documents, Publishing) | F2.3 | opens under 100 ms from cache |
| F2.8 | UI+API | Owners/landlords as contacts: multiple properties, mandates, commission terms | F2.2 | owner shows all their listings and mandate dates |
| F2.9 ★ | API | Matching engine v1: score listing vs requirement with reasons, Strong/Good/Fair, stored matches, recompute job | F2.2, F4.1 lite | unit: "₹5L over budget" reason; panel shows ranked matches |
| F2.10 | API+UI | Import listings from CSV/XLSX with column mapping preview (background job) | F2.2, F1.12 | import 200 rows with mapping; errors downloadable |
| F2.11 | QA | e2e for M2 critical path | all | green |

## M3 Public website v1 ★
| ID | Lane | Fragment | Deps | Acceptance |
|---|---|---|---|---|
| F3.1 ★ | SITE | Site layout, header, footer, RERA strip, fonts, no Motion JS; `public_site` data access with cache tags | F1.3 | public JS under 100 KB gz |
| F3.2 ★ | SITE | Home: hero search tabs, locality autocomplete, featured, micro-markets, rentals, Meet Meghna and Roshan, trust strip, calculators teaser | F3.1, F2.1 | LCP under 2.0 s mobile (Lighthouse) |
| F3.3 ★ | SITE | Search pages `/buy`, `/rent`, `/commercial`, `/new-projects` + programmatic landing pages, filters, sort, pagination, list + map split | F3.1 | counts reconcile; facet canonical rules per sitemap |
| F3.4 ★ | SITE | Listing detail: gallery tabs, fact grid, ₹/sq ft, amenities, map + nearby, agent card, similar, sticky CTA, visit slot chips, FAQ | F3.3 | schema validates (RealEstateListing, Offer, BreadcrumbList) |
| F3.5 ★ | API | Publish toggle in PMS + on-demand `revalidateTag`/`updateTag`; listing edits live on site | F3.4 | e2e: edit price in PMS, site shows it in under 10 s |
| F3.6 | SITE | Area guides and building pages templates + seed content (6 areas, 25 buildings) | F3.1 | FAQPage schema valid |
| F3.7 ★ | SITE+API | Enquiry, visit request, WhatsApp click logging, owner listing form, contact; UTM + first/last touch cookie; create lead via `lead.capture()` | F3.4, F4.2 | e2e: enquiry creates lead with UTM |
| F3.8 | SITE | Calculators: EMI, Maharashtra stamp duty + registration (women concession, metro cess), rent vs buy, carpet converter | F3.1 | unit tests on stamp duty cases |
| F3.9 | SITE | Sitemaps (listings, areas, buildings, blog), robots, llms.txt, OG image routes, canonical/hreflang | F3.4 | sitemap validates; OG image renders |
| F3.10 | SITE | About, team, contact, reviews (real only, placeholder until approved), legal pages, consent-aware tracking (Pixel, GA4 mocks) | F3.1 | cookie banner defaults to essential only |
| F3.11 | QA | Lighthouse CI on 5 public templates; CWV budgets enforced | all | all green |

## M4 CRM core ★
| ID | Lane | Fragment | Deps | Acceptance |
|---|---|---|---|---|
| F4.1 ★ | API | Lead + contact + requirement actions; `lead.capture()` single entry point (dedupe, source, consent, assignment) | F1.6 | unit: duplicate phone flagged Re-engaged |
| F4.2 ★ | API | Dedupe engine: phone normalise, email, trigram name; merge with history | F4.1 | merge keeps all activities |
| F4.3 ★ | UI | Leads Table + saved views + chips + orphan red filter + bulk reassign; dedupe-as-you-type in new lead form | F4.1 | e2e: typing a known phone shows "View existing lead" |
| F4.4 ★ | UI | Lead detail: 3-column record, requirement card, inline edit, autosave, quick actions bar | F4.1 | opens from cache under 100 ms |
| F4.5 ★ | API+UI | Polymorphic timeline with filters (notes, stage changes, tasks now; calls and messages plug in later) | F4.4 | timeline shows events in order with filters |
| F4.6 ★ | API+UI | Pipelines per deal type, stage editor, required fields per stage, lost reasons; Board with realtime presence and "X moved Y" toasts | F4.1, F1.12 | e2e: two browsers see a move in under 2 s |
| F4.7 ★ | API+UI | Routing rule builder in plain language, simulator, round robin/least loaded/territory/stickiness, availability toggle | F4.1 | e2e: website lead assigned by rule in seconds |
| F4.8 | API | SLA timers + escalation jobs (remind, notify manager, reassign) with working hours and holidays | F4.7 | unit with fake clock |
| F4.9 | API+UI | Tasks: types, my day (Today/Overdue/Tomorrow), recurring, reminders, morning digest job | F4.1 | digest job creates notification per agent |
| F4.10 | API+UI | Rules-based lead scoring, Hot/Warm/Cold | F4.5 | score explains factors |
| F4.11 | API+UI | Import/export leads (CSV/XLSX mapping), Calendar view | F4.3 | import 600 seed leads |
| F4.12 | DB | Seed 600 leads with timelines across sources | F4.5 | counts per source match spec |
| F4.13 | QA | e2e: website enquiry to board live | all | green |

## M5 Lead capture adapters
| ID | Lane | Fragment | Acceptance |
|---|---|---|---|
| F5.1 | API+UI | Campaigns root object + 6-step wizard | wizard saves draft and publishes |
| F5.2 | INT | Portal webhook receivers (99acres, MagicBricks, Housing, NoBroker, Square Yards) + signature checks + logs | fake payloads land with right source |
| F5.3 | INT | Portal email parser templates + inbound email mock | sample emails parse to leads |
| F5.4 | INT | Meta Lead Ads adapter: OAuth mock, page/form list, field mapping UI, historical pull, sync logs | mock form maps UTM fields |
| F5.5 | INT | Google lead form adapter + click-to-WhatsApp source | mock lead lands |
| F5.6 | INT | Tracking numbers per campaign (telephony adapter), SMS short codes, tracking emails | inbound to tracking number tags campaign |
| F5.7 | SITE+API | Embeddable form snippet + REST `POST /api/v1/leads` with API keys | external HTML page posts a lead |
| F5.8 | UI | Integrations Playground: fire fake 99acres, Meta, call, WhatsApp events | each button produces a routed lead |
| F5.9 | QA | e2e: fake 99acres and Meta leads land with correct source and owner | green |

## M6 Calling floor
| ID | Fragment | Acceptance |
|---|---|---|
| F6.1 | Telephony adapter interface + mock (rings, durations, recordings, missed calls, webhooks) + provider stubs | mock call completes with recording URL |
| F6.2 | Click-to-call everywhere, number masking by role, log external call | caller never sees full number |
| F6.3 | Calling queues/campaigns: list from filter or upload, assign callers, DND/compliance flags, retry rules | queue of 50 created |
| F6.4 | Call screen: context, requirement, last touches, versioned script panel, objection snippets | script version shown per campaign |
| F6.5 | Preview and power dialer modes with keyboard outcome codes; outcome form auto-opens on hang-up | 50-lead queue worked end to end |
| F6.6 | Dispositions config, missed-call auto-callback tasks, callbacks | missed call creates task |
| F6.7 | Recordings on timeline, transcript/summary via AI mock | timeline shows player + summary |
| F6.8 | Wallboard, leaderboard, daily targets, streaks | live counters update via realtime |
| F6.9 | QA e2e for caller flow | green |

## M7 Messaging
F7.1 WhatsApp adapter + mock (Cloud API shape, BSP stubs) · F7.2 Unified inbox (assignment, 24 h window, notes, canned replies) · F7.3 Template manager with variables, fallbacks, buttons, approval sync mock · F7.4 Tracked listing share (rich card, short link, open and photo-view tracking) · F7.5 Broadcasts with throttling, opt-out, delivery/read · F7.6 SMS (MSG91 DLT) and email (Resend/SES) adapters + email campaigns · F7.7 Instagram DM/comment keyword trigger mock · F7.8 QA: share listing, see "opened" on timeline.

## M8 Visits and walk-ins
F8.1 2-click visit booking with smart defaults (agent, next free slot, listing from matches) · F8.2 Visit types, invitees, owner availability, key pickup link · F8.3 Day route with map and travel times · F8.4 WhatsApp confirmation, reminders, client reschedule link · F8.5 Mobile check-in (GPS radius, photo) + feedback form · F8.6 Today's Agenda with missed slots red · F8.7 Walk-in kiosk + QR form + OTP optional + instant assignment + WhatsApp with 3 matches · F8.8 Visitor log · F8.9 QA: walk-in to WhatsApp under 30 s.

## M9 Rental and lease lifecycle
F9.1 Lease record (L&L terms, lock-in, escalation, notice, registration, police verification) · F9.2 Parties, rent schedule · F9.3 Deposit ledger (double entry, receipts, refund proof, share with tenant and landlord) · F9.4 Renewal pipeline + 90/60/30 reminders + escalation calculator + renewal draft · F9.5 Move-in/move-out inspections with photos · F9.6 Key register · F9.7 Maintenance requests · F9.8 Seed 40 leases · F9.9 QA: reminders fire with fake clock, refund proof shared.

## M10 Deals, projects, bookings, commissions
F10.1 Deal object, offers/counter-offers, documents checklist · F10.2 Projects, towers, floors, unit grid with live status and presence · F10.3 Holds with countdown and auto-release job · F10.4 Pricing schemes, floor rise, PLC, cost sheet generator with bank mapping · F10.5 Payment plans and milestones, demand letters (React-PDF) on WhatsApp/email · F10.6 Booking engine: KYC upload, e-sign mock, approval chain · F10.7 Payments, receipts, GST breakup, interest on delay · F10.8 Commission engine (rules, splits, TDS), invoices, Due/Invoiced/Paid/Settled, expenses · F10.9 Seed 2 projects · F10.10 QA: book a unit end to end, commission invoiced.

## M11 Marketing automation
F11.1 Workflow model + runner on pg-boss · F11.2 Visual canvas (triggers, waits, conditions, branches, actions) · F11.3 Segments/smart lists · F11.4 Audience sync mocks (Meta, Google, hashed) · F11.5 Offline conversions (Meta CAPI, Google) on stage events · F11.6 Ad spend import, ROI, attribution models, cost per visit · F11.7 Budget approvals, NPS, referral tracking · F11.8 QA: visit done sends CAPI mock event.

## M12 CMS complete
F12.1 Page and block model, renderer · F12.2 Drag-drop page builder with live preview · F12.3 Draft/publish/schedule, versions, rollback · F12.4 Blog and guides (TipTap), categories, authors, related listings · F12.5 Area and building content editor · F12.6 Media library (folders, alt text, AI captions mock, bulk upload) · F12.7 Menus, footer, redirects, forms builder, global settings · F12.8 Content editor role isolation · F12.9 Seed 8 posts · F12.10 QA: editor builds a landing page.

## M13 Portals
F13.1 Portal auth (phone OTP mock) and shell · F13.2 Owner portal: listings, enquiries, visits, feedback, offers, lease, statements · F13.3 Weekly listing analytics report job (WhatsApp mock) · F13.4 Tenant/buyer portal: shortlists, visits, documents, payments, renewal, maintenance · F13.5 Partner portal: co-broke listings, lead registration with protection window, passbook, payouts · F13.6 QA.

## M14 Reports and dashboards
F14.1 Dashboard framework (tiles, freshness, drill-down) · F14.2 Role dashboards (Director, Manager, Agent, Caller, Marketing, Accounts) · F14.3 to F14.5 30+ prebuilt reports in three batches · F14.6 Custom report builder · F14.7 Scheduled reports (email/WhatsApp mock), permissioned exports · F14.8 Materialised views/rollups for speed · F14.9 QA: director dashboard under 1 s.

## M15 AI layer and MCP
F15.1 LLM adapter (Claude default, mock offline) · F15.2 Lead summary + next best action · F15.3 Reply drafts · F15.4 Call transcript pipeline (STT adapter) + summary, extraction, sentiment, QA score · F15.5 Listing writer en/hi/mr with fair-housing filter · F15.6 NL search and NL reports · F15.7 Daily briefing, data-quality fixer, price suggestion · F15.8 MCP server (read + safe write tools) · F15.9 QA.

## M16 Mobile, i18n, hardening, go-live docs
F16.1 PWA (Serwist), offline queue for visits and walk-ins · F16.2 hi and mr translations for site and key admin flows · F16.3 Performance pass against all budgets · F16.4 Security review (OWASP, rate limits, RLS audit, secrets) · F16.5 DPDP tooling (consent, export, deletion, retention) · F16.6 Full Playwright suite · F16.7 OpenAPI reference, integration guides, admin guide, README in 5 commands · F16.8 Deployment docs (Vercel bom1, Supabase Mumbai, India data residency).

---

## Critical path
F1.1 → F1.2 → F1.3 → F1.4 → F1.5 → F1.6 → F1.8 → F1.13 → F2.1 → F2.2 → F2.3 → F2.4 → F3.1 → F3.4 → F3.5 → F4.1 → F4.2 → F3.7 → F4.6 → F4.7 → (M5 to M16 can then run in two to three parallel streams: Comms stream M5, M6, M7, M8; Property stream M9, M10; Platform stream M12, M13, M14; then M11, M15, M16.)

## First parallel batch after "go" (M1)
- Agent A (API/DB): F1.1, F1.2, F1.3, F1.13 in sequence
- Agent B (UI): F1.7 tokens and shadcn base (starts after F1.1 scaffold commit)
- After A lands F1.3: Agent A does F1.4 to F1.6; Agent B does F1.8, F1.9; Agent C (QA) does F1.14 and F1.12
- Then F1.10, F1.11 and the M1 demo.
