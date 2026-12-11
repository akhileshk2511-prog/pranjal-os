# Pranjal OS: Product Requirements Document (PRD)

Version 0.1, Phase 1 draft, December 2026. Owner: The Plugin. Client: Pranjal Properties.
Companion docs: `architecture.md`, `data-model.md`, `sitemap.md`, `design-system.md`, `build-plan.md`, `decisions.md`, `_locked-decisions.md`. Research inputs: `docs/research/*.md`.

Conventions in this doc:
- "AC" means acceptance criterion. Every AC is written so a Playwright or Vitest test, or a timed manual check, can pass or fail it.
- "M#" names the milestone from `build-plan.md` that delivers the item. Where a module spans milestones, the first M# is the MVP slice and later ones complete it.
- Facts about Pranjal come only from master prompt Section 1. Everything else in seed or copy is labelled fake or placeholder.
- No em dashes in UI copy. Indian number formatting (₹1,25,00,000, ₹1.25 Cr, ₹85K/month) everywhere.

---

## 1. Product summary

Pranjal OS is one Next.js platform that runs the whole business of a Mumbai residential and commercial broker:

1. **Website**: a public, SEO-first listings site for Pranjal Properties on its own domain.
2. **CMS**: edit every page, listing presentation, blog post, area guide, building page and media item.
3. **PMS**: broker-native inventory (resale, rental, commercial lease, new-project units), owners and landlords, leases, deposits, keys, documents.
4. **CRM**: leads from every source, calling floor, WhatsApp and inbox, tasks, site visits, pipelines, deals, commissions, reports and AI.

It matches the union of Sell.Do and Makanify features, fixes their weaknesses (developer-first model, no rentals or leases, no real website, weak calling, icon-only navigation, slow flows, no audit log or exports), and adds the extras in master prompt Section 7. It is built by The Plugin for Pranjal Properties and must be resellable to other brokers (multi-tenant from day one).

### 1.1 Problem
- Pranjal has 19 years of offline trust (established 2007, per Pranjal) and almost no owned online presence: no website, an under-used Google profile, no CRM.
- Leads arrive from 15+ sources (portals, Meta, Google, WhatsApp, calls, walk-ins, cold lists, referrals, co-brokers) and are tracked in phones, WhatsApp chats and spreadsheets. Nobody can say cost per site visit by source.
- Rentals and resale are the volume; deposit and refund disputes with tenants are a live reputation risk. No competitor product manages the rental lifecycle or deposit records.
- The cold-calling team of about 5 has no dialer, no queues, no scripts and no outcome discipline.

### 1.2 Goals and success metrics

| # | Goal | Metric | Target (90 days after go-live unless stated) |
|---|---|---|---|
| G1 | Capture every lead in one place | Share of leads entered in Pranjal OS vs all known enquiries (audit sample) | 95%+ |
| G2 | Respond faster than any local competitor | Median time to first contact for new inbound leads (working hours) | under 5 minutes; p90 under 15 minutes |
| G3 | Assign instantly | Median time to assign | under 10 seconds |
| G4 | Turn calls into visits | Caller connect to visit-booked conversion | measured from week 1; +30% vs week 1 baseline by day 90 |
| G5 | Own the north-star metric | Cost per site visit by source available on Director dashboard | live from M11; accurate to ad spend imports |
| G6 | Win search for home turf | Organic sessions to listing, area and building pages | indexed within 30 days; 50+ ranking keywords in top 20 for Andheri West micro-market terms by day 90 (placeholder target, confirm with SEO baseline) |
| G7 | Protect reputation on deposits | Leases with a complete deposit ledger (received, held, refunded with proof) | 100% of leases created in the system |
| G8 | Speed is the product | Budgets in Section 9.1 pass in CI | 100% of builds |
| G9 | Adoption | Weekly active users / licensed users | 90%+; callers and agents daily |
| G10 | Resellability | Time to onboard a second broker tenant with branding and domain | under 1 working day using the tenant wizard (M16) |

### 1.3 Principles (apply to every module)
- Every core action in 3 clicks or fewer; lead to scheduled visit in 2.
- Command palette (Cmd/Ctrl+K) and keyboard shortcuts everywhere in admin.
- Labelled, collapsible left navigation; never icon-only.
- Lists in Table, Board, Map and Calendar views where the data fits; saved views, filter chips, bulk actions, import and export on every list.
- Side detail panels with tabs instead of page jumps; inline editing; autosave; undo toasts.
- Optimistic UI (under 100 ms response), realtime updates (under 2 s end to end), skeletons not spinners, virtualised lists.
- One source of truth: a listing edited in the PMS updates the website, matches, owner portal and reports without manual sync.
- AI is visible, editable and never sends on its own unless a workflow explicitly allows it.
- Mock adapters for every external service so the full product runs on localhost with no paid account.

---

## 2. Personas

Scopes below use the data scoping model from Module 6.15: **Own** (records I own or collaborate on), **Team**, **Branch**, **All** (organisation), **Portal** (only records linked to my contact).

### P1. Director (Meghna Gupta, Roshan Gupta)
- **Goals**: grow revenue and commission, see the whole pipeline, protect reputation, know which marketing spend works, keep the team accountable.
- **Jobs to be done**:
  - See today's pipeline value, deals closing, commission owed and deposit liabilities in one glance.
  - Approve discounts, bookings, deletions and budget requests.
  - Review team vs target and caller performance weekly.
  - Personally handle high-value new-project and luxury deals.
- **Key screens**: Director dashboard, pipeline board, reports, approvals inbox, deal detail, deposit ledger, campaign ROI.
- **Permissions**: All modules, All scope, export allowed, settings and roles, approval authority. Can see masked fields unmasked.

### P2. Sales manager
- **Goals**: every lead touched within SLA, visits converting, agents working the right leads.
- **Jobs**: reassign orphan and breached leads; review untouched leads; run morning stand-up from team dashboard; QA calls; set targets.
- **Key screens**: Manager dashboard, lead table with SLA filters, routing rules, wallboard, QA scorecards, team calendar.
- **Permissions**: CRM, PMS read and edit, calling, messaging, visits, reports for Team or Branch scope. Bulk reassign. Export with approval (configurable).

### P3. Agent (field sales, rentals and resale)
- **Goals**: close deals, book visits fast, never miss a follow-up, look professional with clients and owners.
- **Jobs**: work "My day" (tasks, visits, callbacks); share matched listings on WhatsApp; book visits in 2 clicks; check in on site; log feedback; create listings from owner meetings on mobile; negotiate and move deals.
- **Key screens**: My day (mobile first), lead detail panel, listing detail, matching panel, visit route map, inbox, quick add.
- **Permissions**: Own scope for leads and deals; listings in Branch scope (read), own listings edit; no export by default; phone numbers visible for own leads.

### P4. Caller (pre-sales, cold-calling team)
- **Goals**: hit daily dial and connect targets; qualify and hand off warm leads; follow compliance rules.
- **Jobs**: work a queue in preview or power dialer; read the script; record outcome in seconds; schedule callbacks; Push to Sales.
- **Key screens**: Calling floor (queue + call screen + outcome form), my stats and leaderboard, callbacks list.
- **Permissions**: Own and assigned queue leads only; phone numbers masked (dial via system); no listing owner contact details; no export; cannot delete.

### P5. Front desk
- **Goals**: register every walk-in in 20 seconds and route them to an available agent.
- **Jobs**: run kiosk mode; quick-add a visitor; see agent availability; print or show QR at the door; keep visitor log; manage key register check-outs.
- **Key screens**: Walk-in desk, kiosk mode, visitor log, key register, agent availability board.
- **Permissions**: Create leads, read agent availability, read limited lead info (name, assigned agent, status), key register edit. No reports, no exports.

### P6. Accounts
- **Goals**: accurate invoices, collected commissions, clean deposit records, GST and TDS correctness.
- **Jobs**: raise brokerage invoices; record receipts; reconcile payments by bank; settle commissions and payouts; manage deposit ledger entries; issue demand letters.
- **Key screens**: Accounts dashboard, invoices, receipts, commissions ledger, payouts, deposit ledger, bank accounts, expenses.
- **Permissions**: Deals, bookings, payments, commissions, invoices, deposits at All scope; lead contact data read only; export allowed.

### P7. Content editor
- **Goals**: publish pages, posts, area guides and listing presentation quickly; keep SEO healthy.
- **Jobs**: build landing pages with blocks; write blog and guides with AI assist; manage media; set SEO fields; schedule publishing; manage redirects and menus.
- **Key screens**: CMS pages, page builder, posts, area and building editors, media library, menus, redirects, forms builder, SEO preview.
- **Permissions**: CMS full; listing website fields (headline, SEO, featured, display rules); no CRM lead data, no owner contacts, no reports beyond content analytics.

### P8. Owner / Landlord (external, portal)
- **Goals**: get the property rented or sold at the right price, see what the broker is doing, trust the deposit handling.
- **Jobs**: view enquiries, visits and feedback; approve offers; see lease status and documents; receive weekly listing report on WhatsApp; raise or approve maintenance.
- **Key screens**: Owner portal home, my listings, listing analytics, offers, leases, documents, statements.
- **Permissions**: Portal scope: only their properties, listings, leases and related documents. Lead identities masked (first name and area only) unless a deal is agreed.

### P9. Tenant (external, portal)
- **Goals**: find a home, move in smoothly, get the deposit back on time with proof.
- **Jobs**: shortlist; book and reschedule visits; upload documents; see lease, rent schedule and deposit status; raise maintenance requests; request renewal.
- **Key screens**: Portal home, shortlist, visits, documents, lease, deposit statement, maintenance.
- **Permissions**: Portal scope: own shortlist, visits, lease, deposit ledger entries, maintenance requests.

### P10. Buyer (external, website and portal)
- **Goals**: find the right home within budget, understand total cost, move fast with a trusted advisor.
- **Jobs**: search and save; compare; use calculators; book visits; receive cost sheet; follow payment schedule for new projects; upload KYC.
- **Key screens**: Website search, listing detail, calculators, saved searches; portal shortlist, payment schedule, receipts.
- **Permissions**: Public website; Portal scope after phone OTP.

### P11. Channel partner / co-broker (external, partner portal)
- **Goals**: register leads with protection, share inventory, get paid splits on time.
- **Jobs**: register a lead for a project or listing; see protection window status; view shared listings at their visibility level; download brochures; see brokerage passbook, invoices and payouts.
- **Key screens**: Partner portal home, register lead, shared inventory, passbook, invoices, leaderboard.
- **Permissions**: Portal scope: their registrations and deals; shared listings only at granted visibility; client phone numbers of other parties masked.

### P12. Super admin (The Plugin)
- **Goals**: onboard and support tenants, keep the platform healthy, never touch client data without reason.
- **Jobs**: create tenants; configure branding and domains; manage integrations; view system health, job queues and audit logs; impersonate with consent and audit.
- **Key screens**: Tenant admin, integrations, job monitor, audit log, feature flags, Integrations Playground.
- **Permissions**: Platform scope across tenants for configuration; tenant data access only via logged, time-boxed impersonation.

---

## 3. Module map

| Code | Module | Master prompt ref | First M# | Completed in |
|---|---|---|---|---|
| FND | Foundation: shell, auth, RBAC, audit | 5, 6.15 | M1 | M16 |
| CAP | Lead capture and attribution | 6.1 | M4 | M5 |
| ROUTE | Routing and ownership | 6.2 | M4 | M4 |
| LEAD | Lead management and pipeline | 6.3 | M4 | M4 |
| CALL | Calling floor | 6.4 | M6 | M15 (AI) |
| MSG | WhatsApp, SMS, email, inbox | 6.5 | M7 | M7 |
| AUTO | Marketing automation | 6.6 | M11 | M11 |
| VISIT | Site visits and showings | 6.7 | M8 | M8 |
| PMS | Property and inventory | 6.8 | M2 | M10 (projects) |
| LEASE | Rental and lease lifecycle | 6.8 | M9 | M9 |
| DEAL | Deals, bookings, commissions, accounts | 6.9 | M10 | M10 |
| PART | Partners and co-broking | 6.10 | M13 | M13 |
| PORT | Portals (owner, tenant/buyer, partner) | 6.11 | M13 | M13 |
| WALK | Walk-in desk | 6.12 | M8 | M8 |
| RPT | Reports and dashboards | 6.13 | M14 | M14 |
| AI | AI layer and MCP server | 6.14 | M15 | M15 |
| ADM | Admin, security, compliance | 6.15 | M1 | M16 |
| X | Extras (Section 7) | 7 | various | M16 |
| WEB | Public website | 8 | M3 | M12 |
| CMS | Content management | 8 | M3 | M12 |
| INT | Integrations and Playground | 9 | M5 | M11 |
| MOB | Mobile PWA, offline, i18n | 5, 7.12 | M8 | M16 |

---

## 4. Module requirements

### 4.0 FND: Foundation and app shell (M1)
**Purpose**: the frame every other module lives in, fast and keyboard-first.

User stories:
- As any staff user, I want a labelled left nav grouped by job (Today, CRM, Calling, Inbox, Inventory, Leases, Deals, Marketing, Website, Reports, Settings), so that I never guess what an icon means.
- As a power user, I want Cmd/Ctrl+K to find any lead, listing, person, page or action, so that I never navigate through menus.
- As an agent, I want a quick-add (+) for lead, listing, task, visit, note, so that capture takes seconds from anywhere.
- As a director, I want every sensitive action logged, so that I can answer who did what and when.

AC:
1. `pnpm dev` starts Next.js, database, job worker and realtime with one command; `pnpm db:reset && pnpm db:seed` produces the full demo dataset.
2. Login works with email + password and magic link (mock mailbox page in dev); phone OTP via mock shows the code in the dev console and in the Integrations Playground.
3. Demo users exist for every staff persona (P1 to P7, P12) and every portal persona (P8 to P11); a login page in dev lists them.
4. Nav items render according to role; a caller does not see Accounts, Website or Settings.
5. Command palette opens in under 50 ms after keypress, returns results for leads, listings, contacts and actions in under 200 ms on seed data, and runs actions: new lead, new listing, log call, share listing, book visit, go to any module.
6. Shortcuts: `G then L` leads, `G then I` inventory, `G then T` today, `?` shows the shortcut sheet; J/K, E, C, W, V work on lists (see 4.3).
7. Notifications bell shows realtime notifications with unread count; clicking opens the related record panel.
8. Audit log records create, update, delete, export and view of sensitive fields (phone, deposit, KYC) with actor, time, IP, before and after diff; searchable by actor, record and action.
9. Light and dark themes in admin; theme persists per user.
10. Lighthouse accessibility score 95+ on the shell; every nav item reachable by keyboard; visible focus ring in brand blue.
11. Perf panel in dev shows route timing, server query timings and Web Vitals.

### 4.1 CAP: Lead capture and attribution (M4 core, M5 adapters)
**Purpose**: every enquiry from every source lands once, attributed, deduplicated and acknowledged in seconds.

User stories:
- As a marketer, I want campaigns as root objects with their own tracking numbers, emails, forms and short codes, so that I can attribute offline and online media.
- As a manager, I want portal leads (99acres, MagicBricks, Housing.com, NoBroker, Square Yards, Makaan, CommonFloor, Sulekha, Quikr) captured by webhook and by parsing portal emails, so that nothing is copied by hand.
- As a marketer, I want Meta Lead Ads connected with per-form mapping and historical pull, so that every ad lead lands with the right source and project.
- As an agent, I want a duplicate warning while typing a phone number, so that I never create a second record.
- As a director, I want first-touch and last-touch UTM on every web lead, so that I know which campaign really created it.
- As a lead, I want an instant WhatsApp acknowledgement, so that I know the broker received my enquiry.

AC:
1. Campaign wizard has 6 steps (Overview, Tracking emails, Tracking numbers, Input channels, SMS short codes, Review) and can be saved as draft at any step.
2. Campaign can be project-specific or umbrella by location; leads inherit campaign, source and sub-source.
3. Each portal has a webhook endpoint `/api/webhooks/portals/[portal]` with a per-tenant secret; a fake 99acres payload creates a lead with source "99acres" and correct requirement fields.
4. Email parser templates exist for 99acres, MagicBricks, Housing.com, NoBroker and Square Yards; pasting a sample email in the Playground produces the same lead as the webhook path.
5. Meta Lead Ads (mock and real): connect, list pages and forms, map each form to campaign, source, sub-source, project, and field mapping including UTM; "Pull historical leads" imports past leads with progress toast; sync logs show each attempt and error.
6. Google Lead Form webhook and click-to-WhatsApp ad referrals (ctwa_clid, ad id) captured as source and stored on the lead.
7. Embeddable form snippet and REST endpoint `POST /api/v1/leads` with API key work from a plain HTML page on another origin.
8. Inbound WhatsApp message from an unknown number creates a lead; inbound call and missed call (mock IVR) create a lead and a call activity; Instagram comment keyword triggers create a lead (mock).
9. Virtual tracking numbers can be allocated per campaign or source via the telephony adapter; a mock call to a tracking number attributes the lead to that campaign.
10. Every web lead stores first touch and last touch UTM (source, medium, campaign, term, content), gclid, fbclid, landing page and referrer, persisted across sessions for 90 days via first-party cookie (consent aware).
11. Dedupe on create matches normalised phone (E.164), email, and fuzzy name (trigram similarity over 0.6 plus same locality); exact phone or email match never creates a duplicate.
12. Phone field shows "Existing lead: {name}, owned by {agent}. View existing lead" within 300 ms of the 10th digit.
13. Repeat enquiry on an existing lead adds a source touch, sets flag "Re-engaged", notifies the owner, and appears on the timeline.
14. Merge UI shows two records side by side, lets the user pick field winners, keeps all activities from both, and is undoable for 6 seconds and auditable after.
15. Instant acknowledgement: within 10 seconds of creation, the lead receives a WhatsApp template (or SMS fallback) when consent and template exist; logged on the timeline.
16. Optional Insta call: when enabled for a source, the system calls the assigned agent and bridges the lead within 30 seconds of creation (mock simulates the bridge).
17. Lead card shows time to assign and time to first contact, coloured against SLA.
18. Bulk import accepts CSV and XLSX (any Excel version via SheetJS), shows a column mapping preview with sample rows, validates, dedupes, and runs in background with a downloadable error file.

### 4.2 ROUTE: Routing and ownership (M4)
**Purpose**: the right person owns every lead within seconds, and nothing goes stale.

User stories:
- As a manager, I want to write rules in plain language ("When a lead comes from 99acres for Rent in Lokhandwala under ₹1L during working hours, assign to Team Rentals by round robin"), so that I can change routing without a developer.
- As a manager, I want to test a sample lead against the rules, so that I know which rule will fire.
- As an agent, I want returning leads to come back to me, so that my relationship is respected.
- As a manager, I want SLA escalation, so that untouched leads are reassigned automatically.
- As a caller, I want to Push to Sales with notes, so that the agent starts the conversation informed.

AC:
1. Rule builder sentence form: When [source/campaign] for [purpose, property type, locality, budget band, project, language, NRI] during [hours/days], assign to [person, team round robin, weighted, least loaded, skill/language, territory]; drag to reorder priority; on/off toggle per rule.
2. Simulator: enter or pick a lead; shows the first matching rule, the chosen assignee and why each earlier rule did not match.
3. Stickiness: a lead that matches an existing contact owned in the last N days (configurable, default 180) goes to the previous owner if available.
4. Working hours and holiday calendar per team; out-of-hours leads assign to the next working shift or fallback owner as configured.
5. Agent availability toggle (Available, Away, On leave) excludes the agent from routing immediately.
6. Capacity cap per agent (max open new leads) respected by round robin and least loaded.
7. SLA timers per stage (default: first contact 15 min in working hours); escalation chain: remind owner, notify manager, reassign, send fallback WhatsApp to lead; each step logged.
8. Orphan leads (no owner, or owner inactive) appear in a red default saved view and in the Manager dashboard count.
9. Exactly one owner per lead; collaborators list; bulk reassign from table with reason; reassignment logged and toasted to old and new owner.
10. Push to Sales creates a hand-off event with notes, moves stage to the configured sales stage, assigns per sales rules, and notifies the agent; measured as caller conversion.
11. A website lead is assigned in under 5 seconds p95 from submission on seed data.

### 4.3 LEAD: Lead management and pipeline (M4)
**Purpose**: one clean record per person with their requirement, full history and next step.

User stories:
- As an agent, I want a structured requirement card (Buy, Rent, Lease; residential or commercial; BHK; carpet range; budget or rent + deposit; localities; possession; furnishing; parking; purpose; financing; pre-approved), so that matching works.
- As an agent, I want a timeline with every call, message, visit, share and stage change, filterable, so that I know the full story in seconds.
- As a manager, I want pipelines per deal type (Rental, Resale, New project, Commercial lease) with required fields per stage and lost reasons, so that data quality holds.
- As an agent, I want a board with live updates, so that I see the team move in real time.
- As an agent, I want my tasks as Today, Overdue, Upcoming with one-tap call, so that I never miss a follow-up.

AC:
1. Lead record holds: one or more contacts (phones, emails, WhatsApp), one or more requirements (structured), source and campaign with UTM, owner, collaborators, stage, score, temperature (Hot, Warm, Cold), tags, custom fields, documents, consent flags.
2. Detail opens as a side panel with tabs (Overview, Timeline, Matches, Visits, Deals, Documents, Messages) in under 100 ms from cache; full page available via URL.
3. Inline edit of any field with autosave and undo toast; required-field rules enforced on stage move with a clear inline prompt.
4. Timeline shows calls (recording player and AI summary), WhatsApp, SMS, email, notes, tasks, visits, stage changes, listings shared and opened, documents, payments; filters by type; search within timeline.
5. Pipelines configurable in settings: stages, order, probability, required fields, rotting days, lost reasons, revival rules (e.g. reopen when lead re-engages).
6. Default Rental pipeline: New, Contacted, Qualified, Visit scheduled, Visit done, Negotiation, Token, Agreement, Closed won / Lost. Defaults for Resale, New project and Commercial lease defined in seed.
7. Views: Table (virtualised, 10,000 rows at 60 fps), Board (dnd-kit, spring drag, drop preview), Calendar (by next action date), Map (by preferred locality); saved views personal or shared; filters as chips; bulk actions (assign, stage, tag, add to queue, share listings, export).
8. Board shows live presence avatars and "Riya moved Asha Rao to Visit scheduled" toasts within 2 seconds of another user's move.
9. Keyboard on lists: J/K move, Enter open, E edit, C call, W WhatsApp, V book visit, X select, Shift+X range.
10. Scoring: rules-based score 0 to 100 (source quality, budget fit vs inventory, engagement, recency, visit done, revisits) plus AI score with plain-language explanation (M15); temperature derived and overridable.
11. Tasks: types callback, meeting, site visit, document, payment, custom; due date and time; recurring; reminders by push, email, WhatsApp; Today / Overdue / Tomorrow / Upcoming groups; one tap call or WhatsApp from the task.
12. Daily morning digest per agent at 08:30 IST (configurable) on WhatsApp or email: today's visits, overdue tasks, hot leads, new matches.
13. Lost requires a reason; lost leads with revival rule reappear on the trigger (new matching listing, re-enquiry).
14. A website lead appears on the board for the assignee within 2 seconds end to end on localhost.

### 4.4 CALL: Calling floor (M6, AI parts M15)
**Purpose**: a true calling floor that beats both competitors: queues, dialers, scripts, outcomes and accountability.

User stories:
- As a caller, I want a queue I can work in preview or power mode, so that I spend time talking, not searching.
- As a caller, I want the lead context, script and objection snippets on the call screen, so that I sound prepared.
- As a caller, I want the outcome form to open on hang-up, so that I record the result in seconds.
- As a manager, I want a live wallboard and QA scorecards, so that I can coach.
- As a director, I want promotional calls flagged and DND-scrubbed, so that we stay TRAI compliant.

AC:
1. Telephony adapter interface with mock plus stubs for Acefone, Exotel, MyOperator, Tata Smartflo, Knowlarity, MCUBE, Twilio, generic SIP; mock simulates ring, answer, busy, no answer, duration, and a recording file.
2. Click-to-call from any phone number in the app rings the agent's phone or browser (WebRTC where provider supports); call activity created at dial and updated on events.
3. Number masking by role: callers and partners see masked numbers (+91 90000 0XX42) and dial through the system.
4. Queues: create from upload or from a saved filter; assign callers; mode preview or power; retry rules (attempts, gap, time windows); callback scheduling; DND scrub status per number; list type flag "Enquired" (transactional) vs "Cold" (promotional, requires 140-series caller ID).
5. Cold lists cannot be dialled from a non-140-series caller ID; attempts outside 09:00 to 21:00 IST are blocked.
6. Call screen: lead context, requirement, last 5 interactions, script panel (versioned per campaign), objection snippets, quick fields editable during call.
7. On hang-up the outcome form opens automatically: disposition (configurable; defaults Interested, Call back, Not interested, Wrong number, DND, Busy, No answer, Switched off), next step, follow-up date, notes; keyboard codes 1 to 9 select dispositions; Enter saves and loads next lead in power mode.
8. Missed inbound calls create a callback task assigned to the owner within 1 minute.
9. Manual "Log external call" with duration and outcome.
10. Recording player on timeline; AI transcript, summary, requirement extraction into fields (with accept/reject), sentiment, talk-listen ratio, keyword flags (M15).
11. QA scorecards: manager scores calls against configurable criteria; caller sees feedback.
12. KPIs per caller: dials, connects, talk time, average handle time, first-contact time, callbacks kept, conversions to visit; live wallboard and leaderboard; daily targets with progress bars.
13. Done when: a caller works a 50-lead queue end to end on mock telephony in power mode with every outcome recorded and no page reload.

### 4.5 MSG: Messaging, WhatsApp, SMS, email (M7)
**Purpose**: every conversation in one inbox and on the right lead's timeline.

User stories:
- As an agent, I want a unified inbox (WhatsApp, Instagram DM, website chat, email, SMS) with assignment, so that no message is missed.
- As an agent, I want to share a listing on WhatsApp as a rich card with a tracked link, so that I know when the client opens it.
- As a marketer, I want templates with variables mapped to CRM fields and fallbacks, so that broadcasts personalise safely.
- As a director, I want opt-outs honoured automatically, so that we comply with DPDP and Meta policy.

AC:
1. WhatsApp adapter interface with mock and stubs for Meta Cloud API, Gupshup, Interakt, AiSensy, Wati, Gallabox.
2. Inbox: conversation list with filters (mine, unassigned, channel, unread), assignment, internal notes, canned replies, AI reply draft (M15), 24-hour window indicator with countdown; outside the window only approved templates can be sent.
3. Template manager: category, language, header (text, image, document, video), body with variables mapped to CRM fields with fallbacks, footer, buttons (quick reply, URL, call); approval status synced (mock approves after a delay).
4. Broadcasts to segments with throttling, opt-out handling (STOP keyword and button), delivery and read tracking per recipient.
5. Listing share: card with cover image, price, key facts and tracked link `/l/{code}?r={recipient token}`; opening the link logs "Opened" on the timeline within 2 seconds, including which photos were viewed.
6. Share brochures, cost sheets and location pins from the lead panel.
7. SMS adapter (MSG91) with DLT template IDs and sender IDs; editable variable parts only where the DLT template allows.
8. Email adapter (Resend, SES) with templates and campaigns (setup, audience, design, review), open and click tracking.
9. Done when: share a listing to a seed lead, open the link in another browser, and see "Opened" on the timeline.

### 4.6 AUTO: Marketing automation (M11)
**Purpose**: nurture and closed-loop attribution without manual work.

User stories:
- As a marketer, I want a visual workflow canvas, so that I build drips with waits, branches and AI steps.
- As a director, I want CRM stages sent back to Meta and Google as conversions, so that ads optimise for visits and deals, not form fills.
- As a director, I want cost per lead, per qualified lead, per visit and per deal by campaign, so that I fund what works.

AC:
1. Canvas nodes: triggers, wait (duration, until time, until event), condition, branch, actions (send WhatsApp, SMS, email; create task; change stage; assign; update field; webhook; AI step).
2. Triggers: lead created, stage changed, visit scheduled, visit done, visit missed, no activity for N days, listing price dropped, new listing matches saved requirement, lease expiring, birthday or anniversary, form submitted.
3. Frequency caps per contact per channel; quiet hours; test mode with a sample lead; run history per contact.
4. Segments (smart lists) by any field and behaviour; live counts.
5. Audience sync to Meta Custom Audiences and Google Customer Match with SHA-256 hashed identifiers (mock logs payloads).
6. Offline conversions to Meta CAPI and Google (lead qualified, visit done, deal won with value) with dedupe keys; Done when: marking a visit done sends a CAPI event in the mock and it shows in the sync log.
7. Ad spend input manually or via import; ROI by campaign: CPL, CPQL, cost per visit, cost per deal; attribution models first, last, linear.
8. Budget requests with approval chain; NPS and feedback forms after visits and closures; referral program with tracked links and rewards ledger.

### 4.7 VISIT: Site visits and showings (M8)
**Purpose**: the fastest visit booking in the market and accountable field work.

User stories:
- As an agent, I want to book a visit in 2 clicks with smart defaults, so that booking happens during the call.
- As an agent, I want a day route across multiple properties with travel times, so that I plan my field day.
- As a client, I want a WhatsApp confirmation and a reschedule link, so that I can change the time myself.
- As a manager, I want GPS check-in and feedback, so that visits are real and learnings are captured.

AC:
1. From a lead panel: click "Book visit" (1), confirm the prefilled sheet (2). Defaults: top matched listing or the listing in context, next free slot of owner agent within working hours, visit type from listing type, lead's preferred time if known.
2. Visit types: site visit, home visit, online video tour, office meeting.
3. Multi-property route for a day: map with ordered stops and travel times (maps adapter), drag to reorder.
4. Owner or landlord availability and key pickup step (links to Key register); invitees; WhatsApp confirmation and reminders (24 h and 2 h); client reschedule link with available slots.
5. Mobile check-in records GPS and photo; check-in more than 300 m from the property is flagged (configurable) and logged.
6. Post-visit feedback form (liked, disliked, budget reaction, next step, interest level) opens after check-out; feeds scoring; revisits counted.
7. Missed visit alerts to agent and manager 15 minutes after slot end without check-in.
8. Today's Agenda dashboard with missed slots in red.

### 4.8 PMS: Property and inventory management (M2 core, M10 projects)
**Purpose**: broker-native inventory that powers matching, the website and owner reporting.

User stories:
- As an agent, I want to create a listing with photos in under 2 minutes on mobile, so that I list during the owner meeting.
- As an agent, I want matched buyers and tenants ranked with reasons, so that I share the right listing to the right people.
- As a director, I want owners and landlords as first-class contacts with mandates and commission terms, so that supply is managed like demand.
- As a content editor, I want a publish toggle and website fields on the listing, so that the website updates from one source.

AC:
1. Property types: apartment, villa/bungalow, row house, penthouse, studio, PG/co-living, office, shop, showroom, warehouse, land/plot, whole building/redevelopment.
2. Listing types: Resale, Rent, Lease (commercial), New project unit, Pre-leased, Redevelopment.
3. Listing record holds every field in master prompt 6.8 (title AI-editable, society, wing, floor and total floors, private unit, micro-market, address, geo pin, carpet/built-up/super built-up with auto conversions, BHK, baths, balconies, facing, view, furnishing with inventory checklist, parking, age, OC/CC, RERA no., amenities, maintenance, property tax, price or rent, deposit, negotiable, brokerage terms, availability date, preferred tenants, pet policy, keys location, media, photo-readiness checklist, documents, internal notes, status, mandate with dates).
4. Status set: Draft, Available, On hold, Under offer, Sold, Rented, Off-market, Expired; transitions logged; Sold or Rented removes from website search within 10 seconds and shows "Let out" or "Sold" on the detail page.
5. Fair-housing guard: preferred-tenant and public copy fields reject religion, caste, community and diet preferences, with an inline explanation; allowed values: family, company lease, working professionals, students (configurable).
6. Media: multi-upload with drag ordering and cover selection, auto AVIF/WebP and blur placeholders, EXIF location stripped, labels (Actual photo, Artist's impression, Floor plan, Video, 360); photo-readiness checklist flags missing rooms.
7. Owners and landlords: contact role owner/landlord; multiple properties; mandate agreements (exclusive or open, dates, commission terms); communication history; portal access invite.
8. Matching engine v1: listing to leads and lead to listings; score with band Strong, Good, Fair and explicit reasons ("₹5L over budget", "2 km from Lokhandwala", "Pet policy matches"); bulk share to matched leads with per-recipient tracking; alerts when a new listing matches a saved requirement.
9. Views: Table, Board (by status), Map (MapLibre with clustered pins in brand blue), Gallery.
10. Building/society records with amenities, age, OC status, photos, typical prices, past deals; listings link to buildings.
11. New projects (M10): developer, project, towers, floors, unit grid with status (Available, Hold, Booked, Sold, Blocked), live presence ("3 viewing"), hold with countdown and auto-release, pricing schemes, floor-rise and PLC rules, cost sheet generator with charges mapped to bank accounts, payment plans (CLP, TLP, subvention), brochure and price sheet library, CP brokerage slabs per project.
12. Key register: who holds which keys, check-out and check-in log with time and person.
13. Portal syndication: export feed formatter per portal where supported; "Copy for portal" per portal; track which portals each listing is on.
14. Done when: create a listing with 10 photos in under 2 minutes on a mid-range phone profile; matches show with reasons.

### 4.9 LEASE: Rental and lease lifecycle (M9)
**Purpose**: the feature neither competitor has, and the answer to Pranjal's deposit reputation risk.

User stories:
- As an agent, I want to track each leave-and-licence agreement with lock-in, escalation and notice, so that renewals and disputes are handled on facts.
- As accounts, I want a deposit ledger with proof for every receipt, hold and refund, so that any dispute is settled by records.
- As a landlord and tenant, I want to see the same deposit statement, so that trust is shared.
- As an agent, I want renewal reminders at 90, 60 and 30 days, so that renewals become brokerage.

AC:
1. Lease: parties (licensor, licensee, co-applicants), listing/property, start, end, lock-in, escalation %, notice period, rent, deposit, maintenance responsibility, registration status (pending, registered with no. and date), police verification status, stamp duty paid.
2. Rent schedule generated from lease terms with escalation applied.
3. Deposit ledger entries: received, held, deduction (with reason and evidence), refunded, each with amount, date, mode, reference and proof upload; running balance; statement PDF shareable to tenant and landlord via WhatsApp.
4. Renewal pipeline board (Upcoming 90, 60, 30, Negotiating, Renewed, Vacating); reminders fire at 90/60/30 days to agent, landlord and tenant (configurable channels).
5. Move-in and move-out inspections with room checklist, photos and signatures (typed name + OTP); comparison view at move-out.
6. Maintenance requests from tenant portal with photos; status; landlord approval of estimates.
7. Tenant and landlord documents per lease; brokerage invoice raised on renewal.
8. Escalation calculator and one-click renewal agreement draft (template with merge fields; AI assist optional).
9. Done when: a seed lease with end date in 90 days produces reminders at 90/60/30 (time-travel test) and a refund entry with proof is visible in both portals.

### 4.10 DEAL: Deals, bookings, commissions, accounts (M10)
**Purpose**: from offer to commission received, with GST-correct paperwork.

User stories:
- As an agent, I want a deal linking leads, listing, owner and co-broker with an offer log, so that negotiation is recorded.
- As a buyer, I want to book a new-project unit with KYC and e-sign online, so that booking is fast.
- As accounts, I want demand letters raised automatically on milestones, so that collections run on time.
- As a director, I want commission splits computed by rule, so that payouts are fair and fast.

AC:
1. Deal object: lead(s), listing or unit, owner, co-broker or CP, deal type, value, expected close, offers and counter-offers with timestamps, token amount, agreement milestones, document checklist per deal type.
2. Booking engine: hold unit, KYC upload (Aadhaar masked to last 4, PAN, photo, address proof), booking form, e-sign via adapter (mock), approval chain, confirmation on WhatsApp and email.
3. Payment schedules from payment plan; demand letters auto-raised on milestone completion as branded PDFs, sent on WhatsApp and email; receipts; partial payments; interest on delay; bank account tagging; GST breakup.
4. Commission engine: rules by deal type, project, slab; splits among agents, co-brokers, CPs; invoices GST-compliant (GSTIN, HSN/SAC 997221 placeholder to confirm, CGST/SGST/IGST); TDS; statuses Due, Invoiced, Paid, Settled; "owed to firm" totals; agent incentive calculation.
5. Expenses per deal (photography, ads) for profitability.
6. Done when: book a seed unit end to end (hold, KYC, e-sign mock, token via Razorpay mock) and see the commission split computed and an invoice PDF generated.

### 4.11 PART: Partners and co-broking (M13)
User stories:
- As a co-broker, I want to submit a lead against Pranjal's listing with protection, so that my share is safe.
- As a director, I want shared listings at chosen visibility levels, so that I collaborate without exposing owners.

AC:
1. Co-broker directory with KYC (PAN, GST, bank), visibility levels (summary, full without owner, full).
2. Lead registration with protection window (default 60 days); conflicts flagged when the same phone exists.
3. Commission splits per deal; partner leaderboard.
4. CP workspace for builder projects: onboarding, registration, passbook, invoices and payouts, milestone tracker, broadcasts and events.

### 4.12 PORT: Portals for outside users (M13)
AC:
1. OTP login on phone (mock in dev); mobile-first layouts; no staff navigation visible.
2. Owner portal: listings, enquiries and visit counts, feedback, offers, lease status, documents, statements; weekly listing report on WhatsApp (Extra 3). Done when: owner sees last week's views, WhatsApp opens, enquiries and visits for their listing.
3. Tenant/buyer portal: shortlist, scheduled visits with reschedule, documents to upload, payment schedule, receipts, lease renewal request, maintenance requests, deposit statement.
4. Partner portal per 4.11.
5. Every portal query is restricted to the logged-in contact by RLS; an e2e test proves one owner cannot read another owner's listing by URL tampering.

### 4.13 WALK: Walk-in desk (M8)
User stories:
- As front desk, I want to register a walk-in in 20 seconds, so that the visitor is with an agent immediately.
- As a visitor, I want to scan a QR at the door and fill my requirement myself, so that I do not wait.

AC:
1. Kiosk mode (`/kiosk`) locks to the form, large touch targets, auto-reset after 60 s idle.
2. Fields: name, phone (OTP optional), purpose, BHK, budget, localities, consent checkbox.
3. QR at the door opens the same form on the visitor's phone.
4. Instant assignment to an available agent per walk-in rule; agent notified on phone.
5. WhatsApp thank-you with 3 matched listings sent automatically.
6. Visitor log with time in, agent, outcome.
7. Done when: from form start to WhatsApp sent with 3 matches takes under 30 seconds on localhost (timed e2e).

### 4.14 RPT: Reports and dashboards (M14)
AC:
1. Role dashboards with configurable tiles and "Updated 2 min ago" freshness: Director, Manager, Agent, Caller, Marketing, Accounts (tiles per master prompt 6.13).
2. Director dashboard loads in under 1 second on seed data (server timing).
3. 30+ pre-built reports, each with drill-down to records: lead stage analysis, funnel by source/agent/locality, lost reasons, response times, calling performance, visit analysis, listing performance (views, enquiries, shares, days on market, price changes), inventory ageing, matching effectiveness, lease renewals, deposit ledger, commission statements, forecasting, and the rest listed in `sitemap.md`.
4. Custom report builder: pick object, fields, filters, group, chart; save, share.
5. Scheduled reports by email or WhatsApp; export CSV/XLSX controlled by permission and logged.

### 4.15 AI: AI layer and MCP server (M15)
User stories:
- As an agent, I want a lead summary and next best action on every lead, so that I know what to do in 5 seconds.
- As a director, I want to ask "which source gave the most visits last month", so that I get answers without building reports.

AC:
1. LLM adapter with Anthropic Claude default, OpenAI and Gemini pluggable; mock returns deterministic canned outputs offline.
2. Lead summary and next best action panel with "fields used" list and edit before use.
3. Reply drafts for WhatsApp and email; never auto-send unless a workflow explicitly enables it.
4. Call transcription (speech-to-text adapter), summary, requirement auto-fill with accept/reject, sentiment, QA score.
5. Listing title and description writer in English, Hindi, Marathi with fair-housing filter applied after generation.
6. Photo captioning and room tagging.
7. Natural-language search and reports ("2BHK rentals in Lokhandwala under ₹90K available this month") translated to safe, scoped queries; shows the filters applied.
8. Daily briefing per user; duplicate and data-quality fixer; price suggestion from comparables with the comparables listed.
9. AI voice agent hook for first-call qualification (adapter, off by default).
10. MCP server exposing read tools and safe write tools (create task, add note, update stage) with API key and RBAC scope; every call audited.

### 4.16 ADM: Admin, security, compliance (M1 core, M16 complete)
AC:
1. Organisation, branches, teams, hierarchy/organogram, roles with a permission matrix (View, Create, Edit, Delete, Export per module and per sensitive field), scoping Own/Team/Branch/All.
2. Field-level masking (phones for callers and partners; KYC numbers for all but Accounts and Directors).
3. Approval chains for discounts, bookings and deletions.
4. Auth: email + password, magic link, phone OTP, Google SSO; TOTP 2FA (enforced for Director and Accounts by default); session list with remote revoke.
5. Custom fields, light custom objects, pipeline and stage editor, templates, notification settings, working hours, holidays, branding per tenant.
6. DPDP: consent capture with source, purpose tags and timestamp; data export and deletion requests workflow with SLA; retention rules; DND and opt-out lists; TRAI flags on calling lists.
7. Soft delete with restore (30 days), backups documented, rate limiting on public endpoints, Zod validation on every input, OWASP top 10 review, secrets only in env.

### 4.17 X: Extras beyond competitors (Section 7)
| # | Extra | Milestone | Key AC |
|---|---|---|---|
| 1 | Deposit protection ledger | M9 | Statement with proof shared to both parties (4.9 AC3) |
| 2 | Lease renewal machine | M9 | 90/60/30 reminders, escalation calculator, renewal draft |
| 3 | Listing intelligence | M13 | Per-listing analytics and weekly owner WhatsApp report |
| 4 | Micro-market insights | M14 | ₹/sq ft trends from closed deals and listings, rent yield calculator, comps on area pages and in CRM |
| 5 | Buyer and tenant tools | M3 | EMI, Maharashtra stamp duty and registration (women-buyer concession, metro cess), rent vs buy, affordability, area converter, document checklist |
| 6 | Saved searches and alerts | M3 (save), M7 (alerts) | Phone OTP optional; alerts via WhatsApp/email; feeds CRM |
| 7 | Video-first listings | M3, M12 | Reel/YouTube/Instagram/tour embeds; auto slideshow video later |
| 8 | Content to leads loop | M11 | Comment keyword creates lead and sends listing on DM/WhatsApp (mock) |
| 9 | Closed-loop ads attribution | M11 | CAPI and Google offline conversions; cost per visit north star |
| 10 | Gamification | M6, M14 | Streaks, leaderboards, badges, daily targets |
| 11 | Command palette and 2-click visit | M1, M8 | See FND and VISIT |
| 12 | Offline-first PWA | M16 (visit/walk-in capture from M8) | Offline queue syncs on reconnect without duplicates |
| 13 | Reputation module | M14 | Google review requests after closures via WhatsApp, monitoring, AI response drafts |
| 14 | Society and building database | M2, M3 | Powers listings and `/buildings/[slug]` SEO pages |
| 15 | White-label multi-tenant | M1 (model), M16 (wizard) | Tenant onboarding wizard, branding, custom domain |

### 4.18 WEB: Public website (M3 core, M12 complete)
**Purpose**: an SEO, AEO and GEO grade site that out-ranks local brokers and converts to CRM leads.

User stories:
- As a renter, I want to search Lokhandwala 2 BHK rentals under ₹1L with deposit and pet filters, so that I shortlist fast.
- As a buyer, I want the full material facts, ₹/sq ft, and total cost calculator on the listing, so that I trust the price.
- As Pranjal, I want every enquiry, WhatsApp click and call tap logged to the CRM, so that no lead is lost.
- As an owner, I want to list my property online, so that Pranjal calls me.

AC:
1. Pages and URL patterns per `sitemap.md` and master prompt Section 8: home, `/buy`, `/rent`, `/commercial`, `/new-projects`, listing detail `/property/[type]/[locality]/[slug]-[code]`, `/areas/[locality]`, `/buildings/[slug]`, `/projects/[slug]`, blog, guides, owner form, about, team, contact, reviews, careers, legal, portal entry pages, programmatic landing pages by purpose, locality and BHK.
2. Home: hero search with tabs Buy, Rent, Commercial, New projects; locality autocomplete; BHK; budget; featured listings; browse by micro-market; latest rentals; new projects; "Meet Meghna & Roshan"; trust strip (since 2007 per Pranjal, MahaRERA A51800000756, partners per Pranjal); testimonials from real reviews only (placeholder until supplied); calculators; blog highlights; contact.
3. Search: filters (locality, BHK, budget, carpet, furnishing, possession, amenities, facing, floor, parking, pet-friendly, deposit, available from, verified); sorts (Newest, Price, Most reduced, Verified first); list + map split on desktop, list default with map toggle on mobile; saved search; infinite scroll with crawlable paginated URLs; counts from one query so they always match.
4. Listing detail: gallery (fullscreen, video, floor plan, 360), price and ₹/sq ft, material facts grid (hide empty), description, amenities, society info, map and nearby (metro, schools, hospitals, malls with distances), EMI and stamp duty calculators, similar listings, sticky "Schedule a visit" and WhatsApp CTA, agent card, RERA info with QR for projects, share, save, auto FAQ.
5. WhatsApp CTA logs a lead event (listing code, page, UTM) before redirecting to wa.me with a prefilled message; Call tap logs too.
6. Enquiry form: name, phone, intent, optional message, honest consent line; creates a lead with listing, UTM and source "Website"; thank-you state offers saved search.
7. Publishing: a listing toggled to Published in the PMS appears on the site within 10 seconds (on-demand revalidation by tag); price change reflects within 10 seconds.
8. Schema: RealEstateListing, Offer, Place, LocalBusiness, RealEstateAgent, FAQPage, BreadcrumbList, Article, ItemList; validated in CI with a schema test.
9. Dynamic sitemaps (listings, areas, buildings, projects, blog, landing pages), robots, canonical, hreflang en/hi/mr ready, OG image auto-generated per listing, llms.txt.
10. Core Web Vitals on mobile: LCP under 2.0 s (internal), CLS under 0.05, INP under 150 ms; Lighthouse CI performance 90+, SEO 100, accessibility 95+ on home, search, listing and area templates.
11. Tracking: consent-aware Meta Pixel, GA4, Google Ads tags; server-side events; UTM persisted into every lead.
12. Pages: "How we handle deposits", published brokerage terms, scam-avoidance guide (content placeholders until Pranjal approves wording).

### 4.19 CMS (M3 basic, M12 complete)
AC:
1. Block page builder with blocks: hero, listing grid by query, area card grid, text, image, gallery, video, testimonial, FAQ, CTA, form, calculator, map, team, stats; drag and drop; live preview; draft, publish, schedule; version history with rollback; per-page SEO fields and social preview.
2. Listings edited in PMS with website-specific fields (headline, SEO title and description, featured, display price rules, hide unit number) and a publish toggle.
3. Blog and guide editor (TipTap) with categories, tags, authors, related listings, AI assist.
4. Area and building content editor; media library with folders, tags, alt text, AI captions, bulk upload, watermark; navigation and footer editor; redirects manager (301/302, bulk import); forms builder with fields, routing rules and consent text; global settings (contact, social, RERA, offices).
5. Content editor role can publish content but cannot open CRM data (tested by e2e).
6. Done when: a content editor builds and publishes a landing page with hero, listing grid filtered to Lokhandwala rentals, FAQ and form, without code, in under 15 minutes.

### 4.20 INT: Integrations and Playground (M5, extended through M11)
AC:
1. `src/integrations/<domain>/` for telephony, whatsapp, sms, email, portals, ads (meta, google), maps, geocoding, storage, esign, kyc, payments, llm, stt, calendar, webhooks; each has interface, mock (default in dev), real implementations behind env keys and `LIVE_MODE=true`.
2. Integrations settings page shows each adapter: mode (mock or live), connection status, last event, error log.
3. Integrations Playground (`/app/dev/playground`, Super admin and Director in dev only): fire fake 99acres lead, fake Meta lead, simulated inbound call, missed call, WhatsApp reply, Instagram comment, portal email, payment success; each shows the resulting record link.
4. Outbound webhooks with signing secret and retries; inbound webhook builder; REST API v1 with API keys and OpenAPI spec; Zapier/Pabbly/Make compatible.
5. Done when: fake 99acres and Meta leads land with correct source, campaign and routing (M5).

### 4.21 MOB: Mobile PWA, offline, i18n (M8 partial, M16 complete)
AC:
1. Installable PWA for admin with My day, leads, listings, visits, walk-in quick add, inbox.
2. Offline capture of leads, visit check-ins, feedback, notes and listing drafts with photos; queued and synced on reconnect; idempotency keys prevent duplicates; visible sync status.
3. One-hand reachable primary actions on mobile (bottom bar), 44 px targets.
4. All UI strings in next-intl message files; English complete; Hindi and Marathi keys present with machine-draft marked for review; public site hreflang ready.

---

## 5. Feature parity matrix vs Sell.Do and Makanify

Legend: **Have** = parity with the best of the two; **Better** = parity plus a clear improvement; **New** = neither competitor offers it.

| Feature | Sell.Do | Makanify | Pranjal OS | Module, M# |
|---|---|---|---|---|
| Campaigns as root object with wizard | Yes | No | Have | CAP, M5 |
| Tracking numbers, emails, SMS short codes | Yes | No | Have | CAP, M5 |
| Portal integrations | 16 portals | Main portals | Better: webhook + email parsing, 9 portals, Playground | CAP, M5 |
| Meta Lead Ads mapping + historical pull | Yes | Basic | Have | CAP, M5 |
| Click-to-WhatsApp ad attribution | Partial | Partial | Better | CAP, M5 |
| Dedupe with Re-engaged | Yes | Dupe on typing | Better: both, plus merge UI with undo | CAP, M4 |
| Plain-language routing | No | Yes | Better: plus simulator, stickiness, capacity | ROUTE, M4 |
| Routing by project, skill, language, NRI | Yes | Partial | Have | ROUTE, M4 |
| SLA escalation | Yes | Partial | Have | ROUTE, M4 |
| Orphan filter | No | Yes | Have | ROUTE, M4 |
| Push to Sales | Yes | No | Have | ROUTE, M4 |
| Configurable pipelines | Yes | Yes | Better: per deal type with required fields | LEAD, M4 |
| Kanban with live "X moved Y" | No | Yes | Better: plus presence and spring drag | LEAD, M4 |
| Lead scoring | AI | Score | Better: rules + AI with explanation | LEAD, M4/M15 |
| Labelled navigation, command palette | Icon-only | Partial | New | FND, M1 |
| Import CSV/XLSX with mapping | .xls only | Basic | Better | ADM, M4 |
| Exports and audit log | Partial | Unverified | Better: every list, logged | ADM, M1/M4 |
| Click-to-call | Yes | Yes (one provider) | Better: 7 providers + generic SIP | CALL, M6 |
| Power and preview dialer, queues | Insta calling, bulk | No | Better: keyboard outcomes, retry rules | CALL, M6 |
| Scripts and objection snippets | Partial | No | New | CALL, M6 |
| Outcome form on hang-up | Dispositions | No | Better | CALL, M6 |
| TRAI 140-series and DND flags | Partial | No | Better | CALL, M6 |
| Wallboard, leaderboard, QA | Partial | No | Better | CALL, M6 |
| AI call summary, sentiment | Jarvis | No | Have | AI, M15 |
| WhatsApp templates with variables | Yes | Yes | Have | MSG, M7 |
| Unified inbox | Yes | Yes | Better: plus Instagram DM, website chat, AI drafts | MSG, M7 |
| Tracked listing shares with photo views | No | Partial | New | MSG, M7 |
| Drip / workflow canvas | Yes | Partial | Have | AUTO, M11 |
| Audience sync | Yes | No | Have | AUTO, M11 |
| Offline conversions to Meta/Google | No | No | New | AUTO, M11 |
| ROI per lead, visit, booking | Yes | No | Better: cost per visit north star, attribution models | AUTO, M11 |
| Site visit scheduling | 6 to 8 clicks | Yes | Better: 2 clicks | VISIT, M8 |
| GPS check-in | Yes | No | Have | VISIT, M8 |
| Multi-property route | No | No | New | VISIT, M8 |
| Client reschedule link | No | No | New | VISIT, M8 |
| Resale and rental listings | No | Yes | Better: full Mumbai facts, fair-housing guard | PMS, M2 |
| Owner/landlord CRM and mandates | No | No | New | PMS, M2 |
| Matching with reasons | No | Yes | Better: rentals, resale, commercial, bulk share | PMS, M2 |
| Unit grid with presence and hold timers | Hold timers | Presence | Better: both | PMS, M10 |
| Cost sheets, payment plans, demand letters | Yes | Yes | Have | DEAL, M10 |
| Booking engine with KYC and e-sign | Yes | Partial | Have | DEAL, M10 |
| Commission engine and invoices | CP only | Ledger | Better: splits, GST, TDS | DEAL, M10 |
| Lease lifecycle | No | No | New | LEASE, M9 |
| Deposit ledger with proof | No | No | New | LEASE, M9 |
| Key register | No | No | New | PMS, M9 |
| Channel-partner module | Yes | Partial | Have | PART, M13 |
| Co-broking network | No | Yes | Have | PART, M13 |
| Owner and tenant portals | Customer portal (buyers) | No | New | PORT, M13 |
| Walk-in desk and kiosk | No | Source only | New | WALK, M8 |
| Branded website | Microsite | Subdomain site | Better: SEO-grade own domain, ISR, schema | WEB, M3 |
| Full CMS | No | Basic editor | New | CMS, M12 |
| Pre-built reports | 20 to 25 | Some | Better: 30+ with drill-down + builder | RPT, M14 |
| NL search and reports | Jarvis | AI score | Better | AI, M15 |
| MCP server | Yes | No | Have | AI, M15 |
| Public API | Partial | No | Better: REST v1 + OpenAPI | INT, M5 |
| Offline PWA | Apps | App | Better: offline queue | MOB, M16 |
| Multi-tenant white label | SaaS | SaaS | Have (client owns code) | ADM, M16 |

---

## 6. Key end-to-end flows and budgets

| Flow | Budget | Test |
|---|---|---|
| Open lead, book visit | 2 clicks, under 10 s | Playwright counts clicks from lead panel open |
| Website enquiry to assigned lead visible on assignee's board | under 2 s on localhost | Playwright with two browser contexts |
| Walk-in form start to WhatsApp sent with 3 matches | under 30 s | Timed Playwright on kiosk |
| Create listing with photos on mobile | under 2 minutes | Manual timed test + Playwright mobile viewport |
| Listing published to visible on website | under 10 s | Playwright polling public URL |
| Caller outcome save to next lead loaded | under 1 s | Playwright in power mode |
| Duplicate warning after 10th phone digit | under 300 ms | Playwright |
| Share listing to "Opened" on timeline | under 2 s after open | Playwright |
| Director dashboard first load | under 1 s | Server timing assertion |

---

## 7. Non-functional requirements

### 7.1 Performance (enforced in CI)
- Admin route transition under 150 ms perceived; detail panel open under 100 ms from cache.
- Mutations respond optimistically under 100 ms; server confirms in background; rollback with toast on failure.
- 10,000-lead table scrolls at 60 fps (virtualised).
- Search results under 200 ms on seed data.
- Public site: LCP under 2.0 s on 4G mobile, CLS under 0.05, INP under 150 ms (internal targets, stricter than Google's 2.5 s, 0.1, 200 ms).
- JS budgets: admin route under 200 KB gzipped (target 180 KB), public page under 100 KB gzipped.
- No DB query over 50 ms on seed data; all list queries indexed; no N+1; p95 server response under 300 ms locally.
- Realtime end to end under 2 s.
- Heavy work (imports, AI, PDFs, syncs, broadcasts) runs in pg-boss jobs with progress toasts.
- Measured by: dev perf panel, Lighthouse CI on public templates, size-limit on bundles, Playwright traces, query timing logs.

### 7.2 Accessibility
- WCAG 2.2 AA; keyboard operable everywhere; visible focus; screen-reader labels; 44 px touch targets; colour contrast checked against brand tokens; `prefers-reduced-motion` honoured (fades only).
- axe checks in Playwright on every milestone's key screens.

### 7.3 Security
- RLS on every tenant table; RBAC check in every server action and route handler; Zod validation on every input.
- 2FA for privileged roles; session revoke; rate limiting on auth and public endpoints; CSRF protection via server actions; signed webhooks; secrets only in env.
- Audit log immutable (append-only table, no update/delete grants).
- File uploads scanned for type and size, served via signed URLs; EXIF stripped on public media.
- OWASP top 10 review at M16.

### 7.4 Compliance
- **DPDP Act 2023**: consent capture with purpose, source and timestamp; notice in Hindi and Marathi ready; data principal requests (access, correction, erasure) workflow; retention rules; breach log.
- **TRAI TCCCPR**: DLT template and sender IDs for SMS; 140-series caller ID and DND scrubbing for promotional calls; calling hours 09:00 to 21:00 IST; enquired vs cold list flag.
- **MahaRERA**: agent number displayed site-wide; project RERA numbers and QR on project listings.
- **Fair housing**: block discriminatory preferences in public copy and preferred-tenant fields.
- **GST**: invoices with GSTIN, SAC, tax split; TDS tracking.
- **Data residency**: India region (Mumbai) for database and storage in production; documented.

### 7.5 i18n and formatting
- English first; Hindi and Marathi keys from day one; locale-aware dates (IST).
- Indian digit grouping and short forms (L, Cr, K) via one formatter; ₹ everywhere; areas in sq ft with sq m toggle.

### 7.6 Reliability and data
- Soft delete with 30-day restore; daily backups (production doc); idempotent webhooks; job retries with dead-letter view.
- Seed data clearly fake: +91 90000 0XXXX numbers, example.com emails, labelled placeholder photos.

### 7.7 Copy rules
- Clear, short Indian English; no em dashes; no invented claims about Pranjal; "per Pranjal" for their claims.

---

## 8. Out of scope (for this build)
- Native iOS and Android apps (PWA only).
- Real calls, messages or emails from development; any live adapter without `LIVE_MODE=true` and keys.
- Automated property valuations shown to the public (agent callback instead).
- Accounting ledger beyond invoices, receipts, commissions, deposits and expenses (no full double-entry books or Tally replacement; export to Tally format is a later option).
- Payroll and HR.
- Mortgage origination (EMI calculator and lender referral link only).
- Paid third-party services added without approval.
- Scraping of portals or competitor sites.
- Auto-generated slideshow videos for Reels (listed as later extra; hook only).

---

## 9. Open questions for Pranjal and The Plugin

1. **Services**: confirm the service list as Buy, Sell, Rent and Lease (residential and commercial) plus new projects. Their keynote says Buy, Sell, Rent; the brief adds Lease.
2. **Competitor handles**: Instagram or web links for Code Estate, Properties by Ru, Abrar Teli / Raees Realty; confirm Confidence Real Estate and Aspire names.
3. **Telephony vendor**: which provider to go live with (Acefone, Exotel, MyOperator, Tata Smartflo, Knowlarity, MCUBE)? Do they already hold a 140-series number and DND scrubbing?
4. **WhatsApp**: which number becomes the WhatsApp Business API number, and which BSP (or direct Meta Cloud API)?
5. **Phone numbers**: which single public number to standardise on (audit found 4 in use)?
6. **Domain**: which domain to use (pranjalproperties.in is listed in directories but does not resolve)?
7. **Reviews**: permission to show which real Google reviews on the site, with reviewer first names only?
8. **Team photos and bios**: approved photos and bios for Meghna and Roshan, plus any agents to show.
9. **Partner logos**: permission to display Kanakia, Lodha, Sunteck, Oberoi, Kalpataru names or logos (logos need builder consent).
10. **Brokerage terms**: publish standard brokerage (for example one month's rent for rentals) on the site or keep private?
11. **Deposit page**: approved wording for "How we handle deposits", given the live complaint.
12. **Pipelines**: confirm stage names for Rental, Resale, New project and Commercial lease.
13. **Working hours and holidays** for routing and SLA.
14. **Commission rules**: agent splits, incentives, co-broker default splits.
15. **GST details**: GSTIN, SAC code and invoice series format.
16. **Existing data**: spreadsheets of leads, owners and listings to import at go-live, and their formats.
17. **New projects mandates**: which builder projects they currently represent (to seed real project pages later).
18. **Languages**: which content must be in Hindi or Marathi at launch.
19. **Hosting and budget**: approval for Vercel (bom1) and Supabase (Mumbai) plans at go-live.
20. **Ownership**: tenant model for resale by The Plugin; licence terms for Pranjal's copy of the code.
