# Pranjal OS: CRM and PMS UX research (Phase 0)

Date: 11 Dec 2026. Scope: CRM, calling floor, site visits, inventory, lease and property management, portals, keyboard-first UX.
Method: public product pages, help centres, docs, changelogs and review sites (G2, Capterra). No sign-ups, logins, demos or contact. Patterns are described in our own words; nothing is copied.

Confidence tags used throughout:
- **[O] Observed**: read directly on the vendor's own page or help article during this research.
- **[S] Secondary**: review sites, third-party write-ups, or vendor marketing claims that are not product documentation.
- **[K] Known pattern**: widely documented industry behaviour or prior knowledge, not re-verified this session.

Click counts are inferred from documented flows, not measured in the product.

---

## 1. Summary table

| Product | Category | Navigation model | Standout patterns to borrow | Key weaknesses to beat | Conf. |
|---|---|---|---|---|---|
| Sell.Do | Indian developer CRM | Icon rail, settings tile grid | Campaign capture, routing with stickiness, capacity caps and SLA escalation in working hours, NRI routing, GPS geofenced visit check-in (200 m), partner self-serve hold to token to KYC booking, Jarvis AI hold-expiry nudges | Developer-first, no rental/resale or leases, icon-only nav, long single-column lead page with actions buried under "More", SMS templates not editable, call connectivity complaints, slow support | O/S |
| Makanify | Indian developer + broker CRM | Left sidebar: Dashboard, Leads, Projects, Bookings, Partners, AI | Portal capture (99acres, MagicBricks, Housing, NoBroker), score 0 to 100, WhatsApp templates on stage change, tower/floor inventory, hold then booking with KYC, CLP/milestone payment plans, demand letters, co-broking network, "AI says" action cards with Call now / Snooze | Click-to-call only (MyOperator), no owner CRM, no lease lifecycle, young product (2024), annual-only per-user billing, WhatsApp credits extra | O/S |
| Follow Up Boss | US agent/team CRM | Top nav + Inbox + People | Smart Lists as daily work queues, advance-arrow calling through a list, team inbox with hand-off, per-source tracking numbers, AI call summaries, leaderboards and "call night" | US-centric, no inventory, no PMS | O |
| Lofty (ex-Chime) | US all-in-one | Left menu, full-page Dialer | Auto-generated Smart Call Lists (today, overdue) with progress counters (8/37), task postpone 1/3/7/30 days, task types incl. auto tasks from Smart Plans | Busy UI, staged rollouts mean screens differ | O |
| kvCORE / BoldTrail | US brokerage platform | Product suite (Front Office, BackOffice, Recruit) | Behavioural alerts from IDX activity, Smart CRM surfacing top opportunities, integrated back office and commissions | Cluttered, steep learning curve, weak mobile, campaign over-messaging, batched alerts | O/S |
| HubSpot | Horizontal CRM | Left nav + record pages | 3-column record: left key facts and log icons, middle tabs (About, Activities, Revenue), right association cards; activity timeline with type tabs, filters and search | Generic, needs heavy config for real estate | O |
| Salesforce RE | Horizontal + industry | App launcher, console | Console tabs, highly configurable objects | Cost, admin burden | K |
| Pipedrive | SMB sales CRM | Left icon rail | Pipeline board, per-stage rotting days (red cards), "always have a next activity" discipline | Single pipeline mental model | O/K |
| AppFolio | US PMS | Left nav by domain | Mobile-first resident app (pay, autopay, maintenance, messaging), AI answers routine resident questions, owner portal with configurable dashboard, e-sign forms, work-order estimate approval with funding request | US accounting model, not for India deposits | O |
| Buildium | US PMS | Left nav | Move-in deposit receipt, move-out withholding/refund/apply flow, resident centre (pay, requests with photos and status, appointment booking, lease docs, reminders for payments and renewals) | US-specific | O |
| Linear | Issue tracker | Sidebar: Inbox, My Issues, Views, Teams, Favorites | Cmd K, `/` search, G-then-X nav, `?` cheat sheet, Space peek, J/K, Shift V display options, Cmd B list/board, personal vs default views | Not a CRM | O |
| Attio | Modern CRM | Sidebar with Records, Lists, Favorites folders | `/` search across name, email, phone, ID; Cmd K quick actions (30+); single-key n/t/c for note/task/email; personal favorites in folders | Small-team bias | O |

---

## 2. Per-product notes

### 2.1 Sell.Do
- **Lead page** [O]: header with lead ID, name, last contacted date and a More menu. Top area holds Requirements (budget, possession, locations, property and BHK types, Add/Edit link), Stage and sub-stage, Tags. Bottom panel: Projects of Interest (per project: visit, brochure, price-quote status with inline actions), Tasks, Calls, Activity (filterable by type; the closest thing to a timeline). Actions: Edit, Schedule Site-visit, Schedule Follow-up, Call, Email, SMS (template only, not editable), Notes, More (Reassign via team then rep, Add conducted visit, Push to sales for pre-sales users).
- **Calling** [O]: click-to-call rings the rep's own phone first, then bridges to the lead. Separate Call Centre and Dialer product page exists; reviewers report call connectivity issues lasting months [S].
- **Site visits** [O]: schedule, confirm, remind; Jarvis AI confirms visits on WhatsApp and reschedules no-show risks; GRE assignment and briefing; geofenced check-in at 200 m, remote check-ins blocked and logged; structured post-visit feedback (interest level, objection, next step, close probability); day board with statuses Checked in, En route, Scheduled, No-show risk; visit-to-booking reports by project, source, rep. Schedule form requires project and date/time; optional team, pick-up location/time, agenda; lead gets SMS confirmation and reminder.
- **Routing** [O]: by project, city, language, source, score, rep load; round robin, skill, project; stickiness; separate NRI rules; capacity caps with instant reassignment; SLA escalation ladder (reminder to rep, alert to lead, then reassign) counting working hours only; human override. No visible rule-builder UI described.
- **Inventory and partners** [O]: unit statuses Available, Held, Sold; partners see scoped stock (no margins, no other partners' leads); self-serve flow: block unit, pay token online, upload KYC, booking created; optional sales-desk approval; AI flags holds near expiry without KYC and offers release or extend. Sibling modules: CP registration and onboarding, brokerage payout, conflict management, CP performance.
- **Newer surface** [O]: Broker App, AI Voice Agents, an MCP server, "AI Agent Army" listed as products.
- **Reviews** [S]: ease of use praised in roughly half of recent Capterra reviews; cons are support speed, call problems, slow setup of inventory and quotations, noisy notifications, learning curve.
- **Inferred click count, lead to scheduled visit** [K/O]: open lead (1), Schedule Site-visit (2), pick project (3), date (4), time (5), optional team/pickup (6), save (7). Matches the known 6 to 8 clicks.

### 2.2 Makanify
- **Shell** [O]: sidebar Dashboard, Leads, Projects, Bookings, Partners, Makanify AI. Dashboard tiles (Hot leads, Bookings, Revenue in Cr) plus an AI alert card with Call now and Snooze buttons.
- **Capture** [O]: 99acres, MagicBricks, Housing.com, NoBroker, Meta, Google, walk-ins, plus OLX, Square Yards, PropTiger, Google Sheets. Claims setup under 4 minutes.
- **Lead management** [O]: timeline with two-way WhatsApp, score 0 to 100, funnel Leads, Qualified, Site visits, Bookings; Meta-approved WhatsApp templates fire on stage change; drips across WhatsApp, SMS, email.
- **Calling** [O]: click-to-call via MyOperator with logging. No dialer or queue.
- **Inventory and sales ops** [O]: tower, block, floor, configuration; auto RERA-aligned cost sheets; hold on verbal commitment then booking with KYC and bank routing; CLP, subvention, milestone payment plans with triggers; Razorpay; demand letters, allotment letters, receipts from templates with CRM shortcodes.
- **Broker side** [O]: one-tap property share to WhatsApp, "Makanify Sites" listing website, partner network for co-broking, AI preference matching of buyers to properties, association tools (member directory, shared inventory, shared lead pools).
- **Reports** [O]: 12 pre-built role-aware reports, targets vs actuals for sales value, units, visits, meetings, calls.
- **Conflict to note** [S]: a third-party fact sheet claims Makanify has exports and audit trails, contradicting our earlier finding. Treat as unverified; do not rely on this weakness in positioning without a demo check.
- **Pricing** [S]: about INR 1,000 per user per month (builder), INR 500 (broker/CP), annual billing, 14-day trial.
- Previously known (not re-verified): dupe check while typing phone, plain-language routing, orphan-lead filter, Kanban with live "X moved Y", match ranking Strong/Good/Fair with reasons, tower grid with live presence, commission ledger.

### 2.3 Follow Up Boss
- **Smart Lists** [O]: saved filter sets (created date, last contact, call count, tags, zip plus price, inactivity windows) opened in one click; calling flow is open list, open first lead, see history and site activity, take notes during call, press advance arrow for next lead. Known community practice "Smart List Zero" means clearing each list daily [K].
- **Calling** [O]: in-CRM calling on desktop and mobile with device switching mid-session, auto-logged date/time/duration on the timeline, results and notes captured live, AI summaries with suggested tasks, per-agent local numbers, branded caller ID, recording, voicemail to inbox, warm transfer, ISA transfer to agent cell, reports for calls, talk time, conversations, appointments by agent, team, source; leaderboards.
- **Team Inbox** [O]: shared inbox for inbound calls, texts, email; grant access to agents or groups; respond or hand off; notes and @mentions; schedule email; trigger action plan; push notifications; per-channel tracking numbers; triage verbs (delegate, defer, do, delete).
- **Action plans and ponds** [K]: action plans are timed sequences of tasks and emails; ponds are shared pools for unclaimed or recycled leads.

### 2.4 Lofty
- **Dialer** [O]: full-page workspace from the left menu; Call List tab; Smart Call Lists auto-built from schedule (Today's tasks, Overdue); standard lists user-built; each row shows progress X/Y, a start-calling icon, archive icon.
- **Tasks** [O]: types Call, Text, Appointment, Other plus automated tasks from Smart Plans; My vs Company tasks; showing requests pinned first; Scheduled, Overdue, Finished buckets; filters by type, origin, pipeline; check to complete; act (call/email) from the task; postpone 1, 3, 7, 30 days; repeat on completion.
- **AI** [O]: Copilot and "AOS" agent layer marketed; rollout staged.

### 2.5 kvCORE / BoldTrail
- [O] Platform split into Front Office, BackOffice (billing, commissions, accounting), Recruit. Smart CRM claims to surface top opportunities; behaviour-adaptive campaigns; branded app.
- [S] Reviews: steep learning curve, cluttered UI, weak mobile, over-messaging new leads, property alerts batched, slow support. Useful as an anti-pattern list.
- [K] Hot sheet / "Today" style opportunity view driven by website behaviour, and a power dialer that steps through filtered lists.

### 2.6 HubSpot
- [O] Record page in 3 columns. Left: highlight (name, email), one-click log icons (note, email, call, task, meeting), configurable key properties, actions menu (follow, history, merge, clone, delete, data export). Middle tabs: About (summary, key properties, signals), Activities (timeline of engagements, stage changes, form fills; filters by date, owner, team; type tabs; full-text search), Revenue, Intelligence. Right: association cards (deals, company) configurable and collapsible, attachments. Custom cards anywhere.

### 2.7 Salesforce Real Estate
- [K] Console with tabbed records, highly configurable objects (property, unit, lease), Experience Cloud portals for tenants and brokers. Lesson: powerful but admin-heavy; avoid requiring an admin for every view.

### 2.8 Pipedrive
- [O] Rotting: per-stage "rotting in N days" toggle; rotten deals turn red on the board.
- [K] Each deal shows next-activity status (overdue red, today green, none warning); Focus/"next activity" discipline; drag across stages; won/lost drop zones appear while dragging.

### 2.9 AppFolio
- [O] Resident app FolioSpace: pay via bank, card, wallet; autopay; split rent (Flex); maintenance from a central inbox; two-way messaging; AI assistant answering due dates, maintenance status, lease details; onboarding guide covering deposits, responsibilities, move-in tasks.
- [O] Owner portal: configurable dashboard with live performance and reports; PDF forms sent for e-sign with auto-filled data; document and communication history; work-order estimates sent for owner approval, with owner able to request funding; easier owner invites and resets.

### 2.10 Buildium
- [O] Move-in: receive deposit, prepaid rent, owner-held liabilities. Move-out: withhold deposit for damages, apply prepaid rent to charges, refund or apply owner-held deposits.
- [O] Resident centre: pay online with logged history, autopay and scheduled payments, deposit alternative, maintenance with photos and live status and appointment booking, lease docs, announcements, SMS, automated reminders for payments and renewals, amenity booking; iOS and Android.

### 2.11 Linear
- [O] Sidebar: Inbox, My Issues, Workspace views, Teams, Favorites. Cmd K command menu for pages and actions; `/` search including by ID; G then I (inbox), G then M (my issues); `?` shortcut list; Cmd-click opens new tab.
- [O] Peek: Space toggles, hold Space for temporary peek, J/K or arrows move focus and the preview follows.
- [O] Display options (Shift V): list/board (Cmd B), group, sub-group (swimlanes), order, toggle visible properties; personal changes by default, "set as default" for workspace, "reset to default".
- [K] C to create, X to select, optimistic UI, instant local-first sync, Escape to back out.

### 2.12 Attio
- [O] Sidebar: Home, Search, Inbox, Tasks, Notes, Emails, Calls, Reports, Sequences, Workflows, Favorites, Records, Lists. `/` search matches name, email, domain, phone, ID, handles, location. Cmd K for 30+ quick actions (e.g. upcoming meetings with RSVP and note creation). Single-key n (note), t (task), c (email), `?` help. Favorites are personal and can be foldered.

---

## 3. Cross-cutting patterns

### 3.1 Navigation
- Best in class: labelled left sidebar with a personal top (Inbox, My Day, My Leads), shared views below, pinned favorites, plus Cmd K and `/` search everywhere (Linear, Attio [O]). Makanify's short sidebar of 6 items is easy to learn [O].
- Avoid: icon-only rails without labels (Sell.Do), product suites split across logins (BoldTrail [O]).
- For us: role-shaped sidebars (caller, agent, front desk, director, property manager) from one shell, same URLs.

### 3.2 Lists, boards, tables, maps, calendars
- One dataset, many layouts with a toggle (Linear Cmd B; group, sub-group, order, visible properties) [O].
- Saved views: personal by default, promotable to team default with reset (Linear) [O]; Smart Lists as work queues with counts (FUB, Lofty progress X/Y) [O].
- Boards: Pipedrive rotting red cards and next-activity status [O/K]; Makanify live "X moved Y" [prior].
- Map view for listings and visits [K]; calendar for visits, showings, lease events [K].

### 3.3 Record and timeline
- HubSpot 3-column (facts and quick-log left, tabs and timeline middle, associations right) is the reference [O].
- Sell.Do keeps requirements, stage, tags and projects-of-interest on top, which is right in content but buried in a long single column [O].
- Timeline must filter by type, owner, date and search bodies (HubSpot) and show WhatsApp two-way inline (Makanify) [O].
- Peek preview from any list without leaving it (Linear) [O].

### 3.4 Calling floor
- Queue source = saved view (FUB Smart Lists, Lofty Smart Call Lists for today/overdue) [O].
- Flow: open queue, see context, call, capture outcome and notes, advance (FUB) [O]. Progress counter per list (Lofty) [O].
- Telephony: bridge-to-own-phone (Sell.Do) vs in-browser/mobile softphone (FUB) [O]; per-agent or per-source virtual numbers, recording, AI summary and suggested tasks [O].
- Accountability: calls, talk time, connects, appointments by agent; leaderboard (FUB) [O].
- Gap in every product's public docs: disposition taxonomy and retry/cooldown rules. We define our own.

### 3.5 Unified inbox
- FUB Team Inbox: shared queue across calls, texts, email; hand-off; notes and @mentions; triage verbs [O]. Attio and Linear have personal notification inboxes [O]. Makanify puts WhatsApp chat in the lead timeline [O].
- For us: WhatsApp-first inbox with personal and team tabs, claim, assign, snooze, and "unanswered over SLA" filter.

### 3.6 Tasks and "My Day"
- Lofty buckets (Scheduled, Overdue, Finished), postpone presets, act from the task [O]; Lofty pins showing requests first [O].
- Pipedrive "every deal has a next activity" [K]. Makanify AI cards with Call now / Snooze [O].
- For us: My Day = overdue, today's calls, today's visits, hot signals, with one-key actions.

### 3.7 Visits and showings
- Sell.Do: geofenced check-in at 200 m with blocked remote attempts logged, GRE assignment, WhatsApp auto-confirm, no-show risk, structured feedback, day board with statuses, visit-to-booking reports [O].
- Lofty pins showing requests [O]. Buildium-style booking against preset availability (used for maintenance) applies to visits too [O].

### 3.8 Pipeline and deals
- Board by stage with rotting thresholds per stage (Pipedrive) [O]; funnel Leads, Qualified, Visits, Bookings (Makanify) [O]; Sell.Do stage plus sub-stage, pre-sales to sales push [O].
- For us: separate pipelines for primary sale, resale, rental, owner acquisition; shared stage vocabulary.

### 3.9 Reports and dashboards
- Role-aware prebuilt reports (Makanify 12) and targets vs actuals [O]; visit-to-booking by project, source, rep (Sell.Do) [O]; calling accountability (FUB) [O]; owner dashboards configurable (AppFolio) [O].

### 3.10 Settings
- Avoid the 24-tile grid (Sell.Do) [prior]. Prefer grouped left-nav settings with search and Cmd K access to any setting [K]; Linear-style workspace vs personal separation [O].

### 3.11 Automation
- Trigger on stage change sends approved WhatsApp template (Makanify) [O]; action plans (FUB) [K]; Smart Plans auto-creating tasks (Lofty) [O]; SLA escalation ladder (Sell.Do) [O]; behaviour-adaptive campaigns with over-messaging risk (BoldTrail) [O/S].
- For us: sentence-style rules ("When a lead from 99acres is not called in 15 working minutes, alert team lead, then reassign"), with dry-run preview and frequency caps.

### 3.12 PMS and lease
- Move-in deposit receipt, move-out withhold/refund/apply (Buildium) [O]; renewal reminders (Buildium) [O]; work-order estimate to owner approval (AppFolio) [O].
- India specifics we must add [K]: 11-month leave and licence agreements, stamp duty and registration tracking, police verification, refundable deposit often large (several months), lock-in periods, escalation clauses (typically 5 to 10 percent), notice periods, brokerage on both sides.

### 3.13 Portals
- Tenant: pay, autopay, maintenance with photos and status, docs, messaging, AI answers (AppFolio, Buildium) [O].
- Owner: dashboard, statements, e-sign, approvals, document history (AppFolio) [O].
- Partner: scoped inventory, self-serve hold and booking (Sell.Do) [O]; co-broking network (Makanify) [O].

### 3.14 Mobile
- FUB: device switching mid-session, push for new leads, call back from field [O]. Sell.Do: on-site feedback and GPS check-in on mobile [O]. BoldTrail mobile criticised [S]. Makanify mobile apps for partners [O].
- For us: installable PWA first, with geolocation check-in, camera, click-to-call and WhatsApp deep links.

### 3.15 Keyboard and command palette
- Linear: Cmd K, `/`, G-chords, `?`, Space peek, J/K, Shift V, Cmd B [O]. Attio: single-key n, t, c; Cmd K quick actions; tab to AI [O].

### 3.16 Onboarding and empty states
- Linear first-run experience changelog exists [O, title only]; Makanify claims 4-minute setup [O]; Sell.Do inventory/quotation setup criticised as slow [S].
- For us: CSV/XLSX/Google Sheets import with column mapping and dedupe preview; empty states that offer the next action and sample data.

---

## 4. Feature parity checklist

Module keys: CAP (capture), LEAD (lead and contact CRM), ROUTE, CALL (calling floor), MSG (WhatsApp/SMS/email inbox), TASK, VISIT, INV (projects, units, listings), DEAL (pipeline, booking), DOC (documents), PAY (payments, collections), CP (channel partners), PMS (leases, tenants, owners), RPT, AUTO, AI, ADMIN, MOB, WEB (public site and CMS).

| Feature | Source | Our module | Phase note |
|---|---|---|---|
| Campaign-based lead capture and source attribution | Sell.Do | CAP | Must |
| Tracking (virtual) numbers per campaign/source | Sell.Do, FUB | CAP, CALL | Must |
| Portal integrations (99acres, MagicBricks, Housing, NoBroker, Meta, Google) | Makanify | CAP | Must |
| Walk-in capture at front desk | Makanify | CAP, LEAD | Must, kiosk-speed form |
| Dedupe on create, Re-engaged flag | Sell.Do | LEAD | Must |
| Dupe check while typing phone | Makanify | LEAD | Must |
| Requirement capture (budget, possession, locations, types, BHK) | Sell.Do | LEAD | Must, structured and multi-requirement |
| Stage plus sub-stage, tags | Sell.Do | LEAD, DEAL | Must |
| Projects of interest with brochure/quote/visit status | Sell.Do | LEAD, INV | Must |
| Pre-sales to sales hand-off | Sell.Do | ROUTE | Must |
| Routing: round robin, project, source, language, skill, score, load | Sell.Do | ROUTE | Must |
| Stickiness to previous owner | Sell.Do | ROUTE | Must |
| NRI rule set | Sell.Do | ROUTE | Should |
| Capacity caps, SLA escalation in working hours | Sell.Do | ROUTE, AUTO | Must |
| Plain-language routing rules | Makanify | ROUTE | Must |
| Orphan-lead filter | Makanify | LEAD | Must, default saved view |
| Click-to-call, bridge to own phone | Sell.Do, Makanify | CALL | Must |
| Insta calling / power dialer queue | Sell.Do, FUB, Lofty | CALL | Must, beats Makanify |
| Recording, AI summary, suggested tasks | FUB | CALL, AI | Should |
| Calling leaderboard and accountability | FUB | RPT | Must |
| WhatsApp templates and two-way chat on timeline | Sell.Do, Makanify | MSG | Must |
| Templates fired on stage change | Makanify | AUTO | Must |
| Drip canvas (WhatsApp, SMS, email) | Sell.Do, Makanify | AUTO | Should |
| Editable SMS where DLT allows | Beat Sell.Do | MSG | Should |
| Site visit scheduling with pickup, agenda | Sell.Do | VISIT | Must, 3 clicks or fewer |
| GPS geofenced check-in, blocked remote | Sell.Do | VISIT, MOB | Must |
| Auto-confirm visits on WhatsApp, no-show risk | Sell.Do | VISIT, AI | Should |
| Structured post-visit feedback | Sell.Do | VISIT | Must |
| Visit-to-booking reporting | Sell.Do | RPT | Must |
| Unit inventory by tower/block/floor/config | Sell.Do, Makanify | INV | Must |
| Tower grid with live presence | Makanify | INV | Should |
| Holds with timers and expiry nudges | Sell.Do | INV, AI | Must |
| Booking engine: token, KYC, approval | Sell.Do, Makanify | DEAL, PAY | Must |
| Cost sheets (RERA-aligned) | Makanify | DOC | Must |
| Payment plans (CLP, subvention, milestone) | Makanify | PAY | Should |
| Demand letters, allotment letters, receipts, via WhatsApp | Makanify | DOC, MSG | Must |
| Channel-partner registration, scoped inventory, payouts, conflicts | Sell.Do | CP | Must |
| Commission ledger | Makanify | CP, DEAL | Must |
| Listings matched to buyers with Strong/Good/Fair and reasons | Makanify | INV, AI | Must, extend to rentals and resale |
| One-tap share listing on WhatsApp | Makanify | INV, MSG | Must |
| Broker listing website | Makanify | WEB | Must |
| Co-broking partner network | Makanify | CP | Later |
| Kanban with live "X moved Y" | Makanify | DEAL | Must |
| Targets vs actuals | Makanify | RPT | Must |
| Prebuilt role-aware reports | Makanify | RPT | Must |
| AI action cards (Call now, Snooze) | Makanify | AI, TASK | Should |
| Natural-language questions over CRM data | Sell.Do Jarvis, Makanify AI | AI | Should |
| Import (beat .xls-only) | Beat Sell.Do | ADMIN | Must: CSV, XLSX, Sheets |
| Exports and audit log | Beat Makanify (unverified) | ADMIN | Must |
| Rental and resale listings | Beat both | INV | Must |
| Owner CRM | Beat Makanify | LEAD, PMS | Must |
| Lease lifecycle, deposits, renewals | Beat both | PMS | Must |
| Tenant and owner portals | AppFolio, Buildium | PMS, WEB | Should |
| Mobile app | Both | MOB | Must, PWA |

---

## 5. Patterns we will use

1. **Command palette everywhere** (Cmd K) for navigation, actions, and any setting; `/` jumps to global search by name, phone, unit or lead ID. [Linear, Attio]
2. **G-chord navigation**: G then D (My Day), G then L (Leads), G then V (Visits), G then I (Inventory), G then P (Pipeline), G then R (Rentals). `?` opens the cheat sheet. [Linear]
3. **Single-key actions on a focused record**: N note, T task, W WhatsApp, C call, V schedule visit, S change stage, A assign. [Attio, Linear]
4. **Space to peek** a lead, unit or listing from any list with J/K moving the preview. [Linear]
5. **Labelled, role-shaped sidebar** with personal section on top, team views below, favorites in folders. [Linear, Attio]
6. **One dataset, many layouts**: list, table, board, map, calendar via a toggle; group, sub-group, order and visible fields in one display menu. [Linear]
7. **Personal views by default, promotable to team default**, with reset. [Linear]
8. **Saved views as work queues with counts and progress** (e.g. "Uncalled 99acres today 8/37"). [FUB, Lofty]
9. **Default system views**: Orphan leads, Overdue follow-ups, Re-engaged, Holds expiring, Leases ending in 60 days. [Makanify, Sell.Do]
10. **Three-column record**: left facts, requirement summary and quick-log buttons; middle tabs (Timeline, Requirements, Matches, Visits, Deals, Docs); right associations (owner, units, partner, tenancy). [HubSpot]
11. **Unified timeline** with WhatsApp, calls with recordings, visits, stage changes, documents; filters by type, owner, date; full-text search. [HubSpot, Makanify]
12. **Dupe check while typing phone** with inline "open existing" and Re-engaged marking on submit. [Makanify, Sell.Do]
13. **Front-desk walk-in mode**: phone first, dupe check, requirement chips, assign to on-floor agent, print or WhatsApp a visit slip, in under 30 seconds. [Makanify capture, our need]
14. **Structured multi-requirement capture** with chips for BHK, budget band, micro-markets, possession, buy/rent, furnished. [Sell.Do]
15. **Power dialer floor**: queue from a saved view, auto-advance after disposition, keyboard dispositions (1 to 9), notes and next task in the same panel, pause and skip, progress bar. [FUB, Lofty, Sell.Do Insta calling]
16. **Disposition form that creates the next step**: outcome, reason, next action date preset (today, tomorrow, 3d, 7d), optional visit booking inline. [Lofty postpone presets, Pipedrive next activity]
17. **Live floor board for managers**: who is on a call, talk time, connects, visits booked; leaderboard. [FUB]
18. **SLA escalation ladder** in working hours: nudge rep, alert lead, reassign, with sentence-style rule editor and dry-run. [Sell.Do, Makanify]
19. **WhatsApp-first inbox** with personal and team tabs, claim, assign, snooze, unanswered-over-SLA filter. [FUB Team Inbox]
20. **My Day**: overdue, today's calls, today's visits, holds expiring, AI-suggested actions with one-click Call now and Snooze. [Lofty, Makanify]
21. **Three-click visit booking** from lead or listing: V, pick slot (unit/project prefilled from matches), confirm; WhatsApp confirmation and reminder auto-sent. [Beat Sell.Do]
22. **Visit day board** with statuses (Scheduled, En route, Checked in, Done, No-show risk) and geofenced check-in from mobile. [Sell.Do]
23. **Post-visit feedback in 4 taps**: interest, objection, next step, likelihood. [Sell.Do]
24. **Match panel** ranking listings Strong/Good/Fair with reasons, one tap to share a set on WhatsApp or schedule visits. [Makanify]
25. **Pipeline boards with per-stage rotting** and next-activity status chips; live "X moved Y" presence. [Pipedrive, Makanify]
26. **Tower grid inventory** with unit status colours, hold timer countdowns, live presence of who is viewing. [Makanify, Sell.Do]
27. **Hold to booking wizard**: hold with timer, token payment link, KYC upload, approval toggle; expiry nudges. [Sell.Do]
28. **Document generation** (cost sheets, demand letters, L and L agreements, receipts) from templates with merge fields, sent on WhatsApp. [Makanify]
29. **Lease lifecycle board**: Draft, Agreement signed, Registered, Police verification, Active, Notice, Move-out, Closed; renewal and escalation reminders. [Buildium, AppFolio, India practice]
30. **Deposit ledger** with receipt at move-in and a move-out settlement screen: deductions with photos, refund, apply to dues. [Buildium]
31. **Owner portal** with dashboard, statements, documents, e-sign, maintenance estimate approval. [AppFolio]
32. **Tenant portal** with dues, payment link, maintenance with photos and status, documents. [AppFolio, Buildium]
33. **Partner portal** with scoped inventory and self-serve holds, no visibility of margins or other partners' leads. [Sell.Do]
34. **Sentence-style automation builder** with frequency caps and preview of who would be affected. [Makanify, BoldTrail anti-pattern]
35. **Optimistic UI and local cache** so every action feels instant. [Linear]
36. **Searchable, grouped settings** (no tile grid), each reachable via Cmd K. [Linear]
37. **Import wizard** for CSV, XLSX and Google Sheets with column mapping, dedupe preview, undo. [Beat Sell.Do]
38. **Audit log and exports** on every list, permission-gated. [Beat Makanify]
39. **Role-aware prebuilt reports** plus targets vs actuals and visit-to-booking funnel by source and rep. [Makanify, Sell.Do]
40. **Mobile PWA** with field mode: today's visits, check-in, call, WhatsApp, quick feedback. [FUB, Sell.Do]

---

## 6. Avoid

- Icon-only navigation and tile-grid settings. [Sell.Do]
- Long single-column record pages with core actions hidden under "More". [Sell.Do]
- Non-editable message templates where regulation does not require it. [Sell.Do SMS]
- Click-to-call without a queue, so callers hunt for the next lead. [Makanify]
- Splitting the product into separate logins or apps for front office, back office, partners. [BoldTrail]
- Automations that flood new leads with messages; batched alerts. [BoldTrail reviews]
- Cluttered dashboards that need training to read. [kvCORE reviews]
- Slow inventory and quotation setup; offer templates and bulk import of towers and units. [Sell.Do reviews]
- Noisy notifications without per-user controls. [Sell.Do reviews]
- Requiring an admin to create a view or report. [Salesforce]
- Single-format import (.xls only). [Sell.Do]
- Positioning on unverified competitor gaps (Makanify exports/audit) until confirmed.
- Copying any vendor text, screenshots or code.

---

## Sources
- Sell.Do: https://support.sell.do/support/solutions/articles/6000083766-lead-details ; https://www.sell.do/real-estate-crm/sales-and-pre-sales/site-visit-management ; https://www.sell.do/real-estate-crm/sales-and-pre-sales/lead-routing ; https://www.sell.do/real-estate-crm/channel-partners/inventory-booking-access ; https://www.capterra.com/p/151826/Sell-Do/reviews/
- Makanify: https://makanify.com ; https://www.capterra.in/software/1080624/Makanify ; https://www.itechguides.com/products/makanify/
- Follow Up Boss: https://www.followupboss.com/features/outbound-calling ; https://followupboss.com/features/smart-list ; https://www.followupboss.com/features/team-inbox
- Lofty: https://help.lofty.com/hc/en-us/articles/53175290518811-Navigating-Your-Call-Lists-Lofty-AOS ; https://help.lofty.com/hc/en-us/articles/360017514112-Task-Management
- BoldTrail/kvCORE: https://boldtrail.com/platform/ ; https://www.capterra.com/p/176447/kvCORE/reviews/
- HubSpot: https://knowledge.hubspot.com/records/work-with-records
- Pipedrive: https://support.pipedrive.com/en/article/the-rotting-feature
- AppFolio: https://appfolio.com/property-manager/resident-experience ; https://www.appfolio.com/articles/owner-experience
- Buildium: https://www.buildium.com/support/academy/move-ins-and-move-outs-for-rentals/ ; https://www.buildium.com/features/tenant-portals-rental-owner-logins/
- Linear: https://linear.app/enablement/guide/navigating-linear ; https://linear.app/docs/peek ; https://linear.app/docs/display-options
- Attio: https://attio.com/help/reference/productivity-collaborating/navigating-your-workspace
