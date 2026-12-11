# Sitemap: Pranjal OS

Every public URL, every admin screen, every portal and kiosk screen, and every API route. Source of truth for routing in `src/app`. Follows `_locked-decisions.md` (single Next.js 16 app, route groups `(site)`, `(app)`, `(portal)`, `(kiosk)`, `cacheComponents` on).

Legend for render modes:
- **Static**: fully prerendered at build, revalidated by tag.
- **PPR**: static shell prerendered (`ensureStatic='navigation'`), dynamic holes streamed (saved state, personalised bits).
- **ISR-tag**: `'use cache'` with `cacheTag(...)`, regenerated on demand by `revalidateTag(tag, 'max')` when the PMS or CMS changes data (target under 5 s from save to live).
- **Dynamic**: rendered per request (auth, private data).

Cache tag naming: `org:{orgId}` prefix is implicit for multi-tenant; tags shown without it. `listing:{id}`, `listings:{purpose}:{locality}`, `area:{slug}`, `building:{slug}`, `project:{slug}`, `post:{slug}`, `page:{slug}`, `nav`, `settings`, `reviews`, `team`.

---

## 1. Public website `(site)`

### 1.1 Core pages

| URL | Purpose | Render | Cache tags | Index | Canonical | Schema (JSON-LD) | Primary CTA |
|---|---|---|---|---|---|---|---|
| `/` | Home: hero search (Buy / Rent / Commercial / New projects tabs), featured, browse by micro-market, latest rentals, new projects, Meet Meghna and Roshan, trust strip, reviews, calculators, blog, contact | PPR (static shell, saved-items count dynamic) | `page:home`, `listings:featured`, `reviews`, `team`, `nav`, `settings` | Yes | Self | `RealEstateAgent` + `LocalBusiness` (office, MahaRERA, geo, hours, sameAs), `WebSite` + `SearchAction`, `BreadcrumbList` (Home) | Search; WhatsApp us |
| `/buy` | All sale listings, Andheri West default | PPR | `listings:sale` | Yes | Self (strip sort/view params) | `ItemList`, `BreadcrumbList` | Enquire on card; Save search |
| `/rent` | All rentals | PPR | `listings:rent` | Yes | Self | `ItemList`, `BreadcrumbList` | Same |
| `/commercial` | Commercial hub: lease and sale, offices, shops, showrooms, warehouses | PPR | `listings:commercial` | Yes | Self | `ItemList`, `BreadcrumbList` | Same |
| `/commercial/lease`, `/commercial/sale` | Commercial results by transaction | PPR | `listings:commercial-lease`, `listings:commercial-sale` | Yes | Self | `ItemList`, `BreadcrumbList` | Same |
| `/new-projects` | New project index with possession, price-from, MahaRERA | PPR | `projects` | Yes | Self | `ItemList`, `BreadcrumbList` | Book a consultation |

### 1.2 Programmatic landing pages (purpose x locality x type x BHK)

Pattern (all lowercase, hyphenated, trailing slash off, no `.html`):

| URL pattern | Example | H1 formula |
|---|---|---|
| `/{purpose}/{locality}` | `/rent/lokhandwala` | "Flats for Rent in Lokhandwala, Andheri West" + live count |
| `/{purpose}/{locality}/{type}` | `/buy/versova/apartments` | "Apartments for Sale in Versova" |
| `/{purpose}/{locality}/{bhk}-bhk-{type}` | `/rent/four-bungalows/2-bhk-flats` | "2 BHK Flats for Rent in Four Bungalows" |
| `/{purpose}/{locality}/{type}/{feature}` | `/rent/oshiwara/flats/furnished` | Curated features only: `furnished`, `semi-furnished`, `pet-friendly`, `with-parking`, `ready-to-move`, `sea-view` |
| `/{purpose}/{locality}/under-{budget}` | `/rent/lokhandwala/under-1-lakh` | Curated budget bands per purpose |
| `/commercial/{lease|sale}/{locality}/{type}` | `/commercial/lease/veera-desai-road/offices` | "Office Space for Lease on Veera Desai Road" |

- `{purpose}`: `buy`, `rent`. `{locality}`: micro-market slug from the locality table (Andheri West, Lokhandwala, Oshiwara, Versova, Four Bungalows, Seven Bungalows, Veera Desai Road, Yari Road, Azad Nagar, D N Nagar, JVLR, Jogeshwari West, Goregaon West, Juhu, Santacruz, Kandivali West). `{type}`: `flats`, `apartments`, `villas`, `penthouses`, `studios`, `row-houses`, `pg`, `offices`, `shops`, `showrooms`, `warehouses`, `plots`.
- Render: PPR. Cache tags: `listings:{purpose}:{locality}`, plus `area:{locality}` for intro copy.
- Schema: `ItemList` (of `RealEstateListing` URLs), `BreadcrumbList`, `FAQPage` when the page has a curated FAQ.
- Page body: intro (CMS, short), filter chips, results, sub-area chips with counts from the DB, "Save this search" block after the first page, SEO link blocks (other BHKs here, nearby localities with counts, features, budgets), locality FAQ.
- Primary CTA: card Enquire / WhatsApp; Save search.

### 1.3 Facet indexing policy

1. **Indexable**: only combinations in the curated landing table above, and only when the result count is at least 3 at render time (checked at build and on revalidate). Pages with 1 to 2 results render with `noindex, follow` and stay in internal links only when count is at least 1.
2. **Zero results**: return 200 with helpful alternatives, `noindex`, excluded from sitemaps.
3. **Query-string filters** (`?budget_min=`, `?carpet_min=`, `?facing=`, `?floor=`, `?amenities=`, `?possession=`, `?sort=`, `?view=map`, `?page=`): never indexable. Canonical points to the nearest curated path (filters stripped). `?page=N` keeps a self-referencing canonical including `page` for crawlable pagination, with `rel=prev/next` style plain `<a href>` links rendered for crawlers below the infinite scroll.
4. **Order of path segments is fixed** (purpose, locality, bhk+type, feature or budget). Any other order 301s to the canonical order.
5. **Map view** is a client state (`?view=map`), `noindex` via canonical, never a separate path.
6. `robots.txt` disallows `/*?*sort=`, `/*?*view=`, `/app`, `/portal`, `/kiosk`, `/api`, `/search` (internal NL search results).

### 1.4 Listing detail

| URL | Render | Cache tags | Index | Canonical | Schema | Primary CTA |
|---|---|---|---|---|---|---|
| `/property/{type}/{locality}/{slug}-{shortcode}` e.g. `/property/flat/lokhandwala/2-bhk-flat-for-rent-in-sky-heights-pp-r-1042` | PPR (static body; "saved" heart and visit-slot availability dynamic) | `listing:{id}`, `building:{slug}`, `area:{locality}` | Yes while status is Available, On hold or Under offer. Sold, Rented, Off-market: stays live 90 days with "Let out" or "Sold" banner and similar listings, `noindex`; then 301 to the building page or locality landing page. Draft or unpublished: 404. | Always to the current slug; any URL with the right shortcode and a stale slug 301s to the current one | `RealEstateListing` with `offers` (`Offer`: price, `priceCurrency: INR`, `availability`, `businessFunction` LeaseOut or Sell), `about` an `Apartment` / `House` / `Accommodation` / `Place` with `floorSize` (carpet, `unitCode: FTK`), `numberOfRooms`, `numberOfBathroomsTotal`, `address`, `geo`, `amenityFeature`, `image`; `BreadcrumbList`; `FAQPage` (auto FAQ from fields); `RealEstateAgent` for the agent | Schedule a visit (slot chips); sticky WhatsApp, Call, Enquire |

- Shortcode is the stable key (`PP-R-1042`, letter R rent, S sale, C commercial, N new-project unit). Only the shortcode is used to look up.
- Unit number is never in the URL or page (private field).
- OG image: `/property/.../opengraph-image` generated per listing (photo, price, BHK, locality, logo).
- Sub-routes (client tabs in the same page, not separate URLs): photos, floor plan, video, map, 360. Fullscreen gallery is `?photo=N` with canonical stripped.

### 1.5 Content and local SEO pages

| URL | Purpose | Render | Cache tags | Index | Schema | Primary CTA |
|---|---|---|---|---|---|---|
| `/areas` | Index of micro-market guides | Static | `areas` | Yes | `ItemList`, `BreadcrumbList` | Explore area |
| `/areas/{locality}` | Area guide: overview, price and rent bands by BHK, trends chart, sub-area chips, buildings, connectivity (Metro 1, 2A, 6, Sea Link), schools, hospitals, good / could be better, listings in area, FAQs, last-updated stamp | ISR-tag | `area:{slug}`, `listings:*:{slug}` | Yes | `Place` (with `geo`, `containedInPlace`), `FAQPage`, `BreadcrumbList`, `ItemList` | See rentals here; Get a rent estimate |
| `/buildings` | Society directory (search by name, filter by locality) | PPR | `buildings` | Yes | `ItemList` | Search |
| `/buildings/{slug}` | Building or society page: facts (age, floors, OC, amenities), live listings, rent and sale bands, map, past deals summary (aggregated, no unit data), FAQs | ISR-tag | `building:{slug}` | Yes when the page has at least 150 words of unique content or 1 live listing; else `noindex` | `ApartmentComplex` (or `Place` for commercial), `FAQPage`, `BreadcrumbList` | Alert me when a flat opens up here |
| `/projects/{slug}` | New project: hero decision facts (price from, possession, configs), sticky section nav (Overview, Prices, Plans, Amenities, Location, Compliances), unit availability (read-only), MahaRERA number + QR + dated check, gated brochure, cost sheet request | ISR-tag (unit availability block dynamic hole) | `project:{slug}` | Yes | `ApartmentComplex` + `Offer` (`lowPrice`, `highPrice` as `AggregateOffer`), `BreadcrumbList`, `FAQPage` | Book a consultation; Get price sheet |
| `/projects/{slug}/brochure` | Gated brochure request then download | Dynamic | none | `noindex` | none | Download |
| `/blog` | Blog index with categories | ISR-tag | `posts` | Yes | `Blog`, `ItemList` | Read |
| `/blog/category/{slug}`, `/blog/tag/{slug}` | Archive pages | ISR-tag | `posts` | Category yes, tag `noindex` | `CollectionPage` | Read |
| `/blog/{slug}` | Post with related listings and areas, inline lead form | ISR-tag | `post:{slug}` | Yes | `Article` (author `Person`, `publisher`), `BreadcrumbList`, `FAQPage` if present | Inline CTA from CMS block |
| `/guides` | Guide hub: buyer, tenant, NRI, legal | Static | `guides` | Yes | `ItemList` | Read |
| `/guides/{slug}` | E.g. `leave-and-licence`, `rera-explained`, `stamp-duty-maharashtra`, `security-deposits`, `nri-buying`, `documents-checklist`, `token-amount-safety` | ISR-tag | `post:{slug}` | Yes | `Article`, `HowTo` when steps, `FAQPage` | Talk to us |
| `/tools` | Calculator hub | Static | none | Yes | `ItemList` | Use tool |
| `/tools/emi-calculator` | EMI | Static (client widget) | none | Yes | `WebApplication`, `FAQPage` | See homes in budget |
| `/tools/stamp-duty-calculator` | Maharashtra stamp duty, metro cess, registration, women concession | Static | `settings:rates` | Yes | `WebApplication`, `FAQPage` | Same |
| `/tools/rent-vs-buy` | Rent vs buy | Static | none | Yes | `WebApplication` | Same |
| `/tools/affordability` | Affordability checker | Static | none | Yes | `WebApplication` | Same |
| `/tools/area-converter` | Carpet, built-up, super built-up, sq ft, sq m | Static | none | Yes | `WebApplication` | Same |
| `/tools/rental-yield` | Rent yield by micro-market | ISR-tag | `insights` | Yes | `WebApplication` | Same |
| `/tools/document-checklist` | Buyer and tenant checklist (printable) | Static | none | Yes | `HowTo` | Download |
| `/videos` | Video tour index filterable by locality | ISR-tag | `media:videos` | Yes | `ItemList` of `VideoObject` | Watch; Enquire |
| `/sell-or-rent-your-property` | Owner listing form (name, phone, property basics, consent) | Static shell, form posts to server action | `page:owners` | Yes | `Service`, `FAQPage` | Submit property |
| `/rent-estimate`, `/price-estimate` | Agent callback request (no automated number) | Static | none | Yes | `Service` | Request estimate |
| `/about` | Story, since 2007 (per Pranjal), CREDAI (per Pranjal), MahaRERA | Static | `page:about` | Yes | `AboutPage`, `RealEstateAgent` | Meet the team |
| `/team` | Directors and agents | ISR-tag | `team` | Yes | `Person` list | WhatsApp agent |
| `/team/{slug}` | Agent profile with their listings | ISR-tag | `team`, `listings:agent:{id}` | Yes | `Person` + `RealEstateAgent` | Contact |
| `/reviews` | Real Google reviews (synced or entered), no fabricated reviews | ISR-tag | `reviews` | Yes | `AggregateRating` only if sourced from first-party collection per Google policy, else none | Leave a review |
| `/contact` | Office, map, hours, phones, WhatsApp, form | Static | `settings` | Yes | `LocalBusiness`, `ContactPage` | Call; WhatsApp; Visit office |
| `/how-we-handle-deposits` | Trust page: deposit ledger, receipts, refund timeline | Static | `page:deposits` | Yes | `WebPage`, `FAQPage` | Talk to us |
| `/brokerage` | Published brokerage terms | Static | `page:brokerage` | Yes | `WebPage` | Talk to us |
| `/careers` | Openings (CMS) | ISR-tag | `page:careers` | Yes | `JobPosting` per opening | Apply |
| `/privacy`, `/terms`, `/dpdp-notice`, `/cookie-policy`, `/fair-housing` | Legal | Static | `page:legal` | Yes (`/cookie-policy` noindex) | `WebPage` | none |
| `/saved` | Saved listings and searches for a visitor (OTP optional) | Dynamic | none | `noindex` | none | Get alerts on WhatsApp |
| `/alerts/manage/{token}` | Manage or unsubscribe alerts | Dynamic | none | `noindex` | none | Save |
| `/r/{code}` | Tracked share link redirect (WhatsApp listing shares), logs open then 302 to listing | Dynamic route handler | none | `noindex`, `X-Robots-Tag` | none | none |
| `/visit/{token}` | Client reschedule or confirm a visit | Dynamic | none | `noindex` | none | Confirm; Reschedule |
| `/f/{formSlug}` | Hosted CMS form (embeddable) | Static shell | `form:{slug}` | `noindex` | none | Submit |
| `/{cmsSlug}` | Catch-all for CMS-built landing pages (checked after all fixed routes), with redirects manager evaluated first in middleware | ISR-tag | `page:{slug}` | Per page setting | Per page | Per page |

Localised variants (ready, off at launch): `/hi/...`, `/mr/...` mirrors with `hreflang` (`en-IN`, `hi-IN`, `mr-IN`, `x-default`). At launch only `en-IN` is emitted.

### 1.6 Portal and kiosk entry pages (public shells)

| URL | Purpose | Index |
|---|---|---|
| `/owners` | Owner portal marketing + "Log in with phone" | Yes |
| `/tenants` | Tenant and buyer portal entry | Yes |
| `/partners` | Co-broker and channel-partner entry + sign-up | Yes |
| `/login` | Staff login (email, magic link, Google, OTP) | `noindex` |

### 1.7 Machine endpoints

| URL | Notes |
|---|---|
| `/sitemap.xml` | Sitemap index generated by `app/sitemap.ts` with `generateSitemaps`: |
| `/sitemaps/listings-{n}.xml` | Live listings, 5,000 per file, `lastmod` from `updated_at` |
| `/sitemaps/landing.xml` | Curated purpose x locality x type x BHK pages that pass the count rule |
| `/sitemaps/areas.xml`, `/sitemaps/buildings.xml`, `/sitemaps/projects.xml` | Content pages |
| `/sitemaps/posts.xml` | Blog and guides |
| `/sitemaps/pages.xml` | CMS pages, static pages, tools |
| `/robots.txt` | `app/robots.ts`; disallows listed in 1.3; points to sitemap index |
| `/llms.txt` | Canonical areas, buildings, projects, guides, tools; facet params to ignore; office facts and MahaRERA number |
| `/llms-full.txt` | Plain text of guides and area FAQs |
| `/feed.xml` | Blog RSS |
| `/opengraph-image` (per route segment) | Dynamic OG images for listings, areas, buildings, projects, posts (Node runtime, cached by tag) |
| `/manifest.webmanifest` | PWA manifest (admin and portal start URLs) |
| `/.well-known/security.txt` | Security contact |

---

## 2. Admin app `(app)` under `/app`

All admin routes: Dynamic (auth), server components for first paint, TanStack Query for interaction, `noindex` + `X-Robots-Tag`. Every list supports Table, Board where stages exist, Map where geo exists, Calendar where dates matter; saved views; filter chips; bulk actions; CSV/XLSX import with mapping preview; export gated by permission.

Detail records open in a **right-side detail panel** (`?panel={type}:{id}` in the URL so it is shareable and survives refresh) over the current list. `Shift+Enter` or the expand icon opens the full page route (`/app/leads/{id}`) for deep work.

### 2.1 Left sidebar nav tree (labelled, grouped, collapsible)

```
[Pranjal logo]                     (org switcher for Super admin)
Search  (Cmd+K)                    Quick add (+)      Notifications

TODAY
  My day                     /app
  Inbox                      /app/inbox
  Tasks                      /app/tasks
  Calendar                   /app/calendar

SALES (CRM)
  Leads                      /app/leads
  Pipeline                   /app/pipeline
  Calling floor              /app/calling
  Visits                     /app/visits
  Walk-ins                   /app/walk-ins
  Deals                      /app/deals
  Contacts                   /app/contacts

PROPERTIES (PMS)
  Listings                   /app/listings
  Buildings                  /app/buildings
  Owners and landlords       /app/owners
  New projects               /app/projects
  Matches                    /app/matches
  Leases                     /app/leases
  Deposits                   /app/deposits
  Keys                       /app/keys
  Maintenance                /app/maintenance

MONEY
  Bookings                   /app/bookings
  Payments and demands       /app/payments
  Commissions                /app/commissions
  Invoices                   /app/invoices
  Expenses                   /app/expenses

MARKETING
  Campaigns                  /app/campaigns
  Automations                /app/automations
  Broadcasts                 /app/broadcasts
  Segments                   /app/segments
  Templates                  /app/templates
  Ad performance             /app/ads
  Reviews                    /app/reviews

WEBSITE (CMS)
  Pages                      /app/cms/pages
  Blog and guides            /app/cms/posts
  Areas                      /app/cms/areas
  Media                      /app/cms/media
  Forms                      /app/cms/forms
  Menus                      /app/cms/menus
  Redirects                  /app/cms/redirects
  Site settings              /app/cms/settings

PARTNERS
  Co-brokers                 /app/partners/co-brokers
  Channel partners           /app/partners/channel

INSIGHTS
  Dashboards                 /app/dashboards
  Reports                    /app/reports
  Market insights            /app/insights

ADMIN (bottom group)
  Settings                   /app/settings
  Integrations               /app/settings/integrations
  Playground (dev only)      /app/dev/playground
  Help                       /app/help
[Agent availability toggle: Available / Away / On leave]   [User menu]
```

Role scoping: a Content editor sees only TODAY (Tasks), WEBSITE and Media; a Caller sees TODAY, Leads (masked), Calling floor, Visits (own); Accounts sees MONEY, Deposits, Reports. Hidden groups are not rendered (not greyed).

Global shortcuts: `Cmd/Ctrl+K` palette, `/` focus list search, `?` shortcut sheet, `C` then `L` create lead (from anywhere outside inputs), `G` then key to navigate (`G D` My day, `G I` Inbox, `G L` Leads, `G P` Pipeline, `G C` Calling, `G V` Visits, `G S` Listings (stock), `G O` Owners, `G R` Reports, `G T` Tasks), `Cmd/Ctrl+B` toggle sidebar, `Cmd/Ctrl+Z` undo last action.

List shortcuts (any record list): `J` / `K` next and previous, `Enter` open panel, `Esc` close panel, `X` select, `Shift+X` select range, `E` edit inline, `C` call, `W` WhatsApp, `V` book visit, `T` add task, `N` add note, `A` assign, `S` change stage, `Cmd/Ctrl+Enter` save form.

### 2.2 Today

| Route | Screen | Views | Panel tabs | Key actions |
|---|---|---|---|---|
| `/app` | My day (role dashboard: agent agenda, caller queue progress, director KPIs) | Cards + agenda list | n/a | Start calling, Open overdue, Today's visits route |
| `/app/inbox` | Unified inbox (WhatsApp, Instagram DM, website chat, email, SMS) | Three-pane: conversations, thread, lead context | Thread, Lead, Notes | Assign, Reply, Template, AI draft, Snooze, Close, Create lead |
| `/app/tasks` | Tasks | Today / Overdue / Upcoming groups, Table, Calendar | Task, Related record | Complete (`Space`), Snooze, Reassign, Bulk |
| `/app/calendar` | Team calendar (visits, tasks, lease events) | Day, Week, Month, Agenda; per-agent lanes | Event | Drag to reschedule, New visit |
| `/app/notifications` | Notification centre | List | n/a | Mark read, Settings |

### 2.3 Sales (CRM)

| Route | Screen | Views | Panel tabs | Key actions and shortcuts |
|---|---|---|---|---|
| `/app/leads` | Leads | Table (default), Board (by stage), Map (by preferred locality), Calendar (next follow-up) | Overview (requirement card, score, next best action), Timeline, Matches, Visits, Tasks, Deals, Documents, Details (all fields, consent, UTM, source history) | New (`C L`), Call `C`, WhatsApp `W`, Visit `V`, Task `T`, Assign `A`, Stage `S`, Merge, Push to sales, Bulk reassign, Export, Import |
| `/app/leads/new` | Quick add (sheet) with dedupe-as-you-type on phone | Form | n/a | Save `Cmd+Enter`, View existing lead |
| `/app/leads/{id}` | Full lead page (three-column: facts left, timeline centre, related right) | Page | Same as panel | Same |
| `/app/leads/import` | Import wizard: upload, map columns, preview, dedupe policy, run (background job with progress) | Wizard | n/a | Start import |
| `/app/leads/duplicates` | Duplicate review and merge queue | Table | Compare side by side | Merge, Not duplicate |
| `/app/leads/orphans` | Saved view: unassigned or owner inactive (red) | Table | Lead | Assign |
| `/app/pipeline` | Pipeline board per deal type (Rental, Resale, New project, Commercial lease) with live presence and "X moved Y" toasts | Board (default), Table, Forecast | Lead or Deal | Drag stage (spring), Stage required-fields prompt, Lost reason |
| `/app/calling` | Calling floor home: my queues, today's targets, leaderboard | Cards | n/a | Start queue |
| `/app/calling/queues` | Queues and call campaigns | Table | Queue: settings, list, assignees, script, retry rules, compliance flag | New queue, Upload list, Filter from leads |
| `/app/calling/session/{queueId}` | Call screen (preview or power dialer): lead context, requirement, last interactions, script and objections, quick fields; outcome form on hang-up | Focus mode | n/a | Call `C`, Skip `S`, Hang up `H`, Outcome keys `1` to `9`, Next `N`, Pause `P` |
| `/app/calling/log` | Call log with recordings, AI summary, sentiment | Table | Call: player, transcript, summary, QA scorecard | Play, Score, Log external call |
| `/app/calling/wallboard` | Live wallboard (TV mode) | Tiles + leaderboard | n/a | Full screen |
| `/app/calling/qa` | QA scorecards for managers | Table | Call + scorecard | Score |
| `/app/visits` | Visits and showings | Calendar (default), Table, Map (day route) | Visit: details, properties, invitees, feedback, check-in (GPS, photo) | New visit (2 clicks from lead), Reschedule, Plan day route, Mark done, Feedback |
| `/app/visits/route/{date}` | Multi-property route for a day with travel times | Map + ordered list | Stop | Reorder (drag), Send to client |
| `/app/walk-ins` | Visitor log, desk quick-add | Table | Walk-in: lead, matched listings sent | Quick add, Open kiosk |
| `/app/deals` | Deals (offers, tokens, agreements) | Board (deal stage), Table | Overview, Offers log, Parties, Documents checklist, Payments, Commission, Expenses, Timeline | New deal, Log offer, Record token, Mark won or lost |
| `/app/contacts` | All people and companies (leads, buyers, tenants, owners, landlords, co-brokers, vendors) | Table | Profile, Roles, Timeline, Properties, Leases, Deals, Consent | New contact, Merge, Data export request |

### 2.4 Properties (PMS)

| Route | Screen | Views | Panel tabs | Key actions |
|---|---|---|---|---|
| `/app/listings` | Listings inventory | Table (default), Board (status), Map, Gallery (cards) | Overview (facts, price history), Media (order, cover, readiness checklist), Website (publish toggle, headline, SEO fields, featured, display rules), Matches (Strong/Good/Fair with reasons), Activity (views, shares, opens, enquiries, visits), Owner and mandate, Documents, Portals (publication status), Notes | New listing, Publish toggle, Share to matched leads, Copy for portal, Change status, Price change, Duplicate, AI title and description |
| `/app/listings/new` | Create listing wizard (property, facts, price, media, publish) targeting under 2 minutes | Stepper with autosave | n/a | Save draft, Publish |
| `/app/listings/{id}` | Full listing page | Page | Same | Same |
| `/app/buildings` | Building and society database | Table, Map | Facts, Amenities, Listings, Past deals, Photos, SEO content | New building, Merge |
| `/app/owners` | Owners and landlords | Table | Profile, Properties, Mandates, Leases, Statements, Timeline, Portal access | Invite to portal, New mandate, Send weekly report |
| `/app/projects` | New projects | Table, Cards | Overview, Towers, Pricing schemes, Payment plans, Brochures, CP slabs | New project |
| `/app/projects/{id}/grid` | Unit grid (tower x floor x unit) with live status, presence, hold countdown | Grid, Table | Unit: cost sheet, hold, booking | Hold (timer), Release, Book, Generate cost sheet |
| `/app/matches` | Matching workbench: listing to leads and lead to listings | Two-pane | Match reasons | Bulk share with tracking |
| `/app/leases` | Leases | Table, Board (renewal pipeline: 90, 60, 30 days, Renewing, Renewed, Vacating), Calendar | Agreement terms, Parties, Rent schedule, Deposit ledger, Inspections (move-in, move-out), Maintenance, Documents, Timeline | New lease, Record rent, Renewal draft, Escalation calc |
| `/app/deposits` | Deposit protection ledger | Table | Entries with proof | Record received, held, deduction, refund; Share proof |
| `/app/keys` | Key register | Table | Key: holder, log | Check out, Check in |
| `/app/maintenance` | Maintenance requests | Board (status), Table | Request: photos, vendor, cost, approvals | Assign vendor, Update status |
| `/app/portals` | Portal syndication status per listing and feed exports | Table | Listing x portal | Export feed, Copy for portal |

### 2.5 Money

| Route | Screen | Views | Panel tabs | Key actions |
|---|---|---|---|---|
| `/app/bookings` | Bookings (new project) | Table, Board (approval chain) | Booking form, KYC, E-sign, Approvals, Payment plan | Approve, Send for e-sign |
| `/app/payments` | Schedules, demands, receipts | Table, Calendar (dues) | Demand, Receipts, GST breakup | Raise demand (PDF), Record payment, Send receipt |
| `/app/commissions` | Commission ledger (Due, Invoiced, Paid, Settled) | Table, Board | Splits, Rule applied, Invoice | Generate invoice, Mark paid |
| `/app/invoices` | GST invoices | Table | Invoice PDF | New, Send, Credit note |
| `/app/expenses` | Expenses per deal or campaign | Table | Expense | New, Attach receipt |
| `/app/bank-accounts` | Bank accounts for cost-sheet mapping | Table | Account | New |

### 2.6 Marketing

| Route | Screen | Views | Key actions |
|---|---|---|---|
| `/app/campaigns` | Campaigns as root object | Table | New (6-step wizard: overview, tracking emails, tracking numbers, input channels, SMS short codes, review), ROI tab |
| `/app/campaigns/{id}` | Campaign detail: sources, numbers, leads, spend, ROI (CPL, CPQL, cost per visit, cost per deal) | Page with tabs | Add spend, Attribution model |
| `/app/automations` | Workflows list | Table | New |
| `/app/automations/{id}` | Workflow canvas (triggers, waits, conditions, branches, actions) with run history | Canvas + side panel | Publish, Test run |
| `/app/broadcasts` | WhatsApp, SMS, email broadcasts | Table | New (audience, template, schedule, throttle) |
| `/app/segments` | Smart lists and audience sync | Table | New, Sync to Meta / Google |
| `/app/templates` | WhatsApp, SMS (DLT), email templates | Table, by channel | New, Sync approval status |
| `/app/ads` | Ad accounts, lead form mapping, offline conversions log | Tabs | Connect, Map fields, Pull historical |
| `/app/reviews` | Review requests and monitoring | Table | Request review, Draft reply |
| `/app/referrals` | Referral program | Table | New code |
| `/app/surveys` | NPS and feedback forms | Table | New |

### 2.7 Website (CMS)

| Route | Screen | Key actions |
|---|---|---|
| `/app/cms/pages` | Pages list (draft, scheduled, published) | New page, Duplicate |
| `/app/cms/pages/{id}` | Block page builder with live preview (desktop, mobile), SEO tab, social preview, versions, schedule | Drag blocks, Publish, Schedule, Rollback |
| `/app/cms/posts`, `/app/cms/posts/{id}` | Blog and guides editor (TipTap) with categories, tags, authors, related listings, AI assist | Publish |
| `/app/cms/areas`, `/app/cms/areas/{id}` | Area guide editor (structured sections + FAQs) | Publish |
| `/app/cms/buildings/{id}` | Building SEO content | Publish |
| `/app/cms/media` | Media library: folders, tags, alt text, AI captions, bulk upload, watermark | Upload, Tag, Replace |
| `/app/cms/forms`, `/app/cms/forms/{id}` | Forms builder (fields, routing, consent text, embed code) | Publish, Copy embed |
| `/app/cms/menus` | Header and footer navigation | Save |
| `/app/cms/redirects` | Redirects manager (301, 302, bulk CSV) | Add, Import |
| `/app/cms/settings` | Global: contact, social, RERA, offices, tracking IDs, consent banner | Save |
| `/app/cms/preview/{token}` | Draft preview (Next draft mode) | n/a |

### 2.8 Partners

| Route | Screen | Key actions |
|---|---|---|
| `/app/partners/co-brokers` | Co-broker directory, shared listings, submissions, splits, leaderboard | Invite, Share listing |
| `/app/partners/channel` | Channel partners: onboarding KYC, registrations with protection window, passbook, payouts, broadcasts | Approve, Pay out |

### 2.9 Insights

| Route | Screen | Key actions |
|---|---|---|
| `/app/dashboards` | Role dashboards (Director, Manager, Agent, Caller, Marketing, Accounts) with configurable tiles and freshness | Add tile, Share |
| `/app/dashboards/{id}` | Dashboard | Drill down |
| `/app/reports` | Report library (30+), grouped by module | Open, Schedule, Export |
| `/app/reports/{key}` | Report with chart, table, drill-down to records | Filter, Export, Schedule |
| `/app/reports/builder` | Custom report builder (object, fields, filters, group, chart) | Save |
| `/app/insights` | Market insights per micro-market (₹/sq ft trends, rent yield, comparables) | Export |
| `/app/ask` | Natural-language search and reports (AI) | Ask |

### 2.10 Settings and admin

| Route | Screen |
|---|---|
| `/app/settings` | Settings home: grouped list with search (not a tile grid): Organisation, People, Sales, Properties, Communication, Website, Integrations, Security, Data |
| `/app/settings/organisation` | Profile, branding, domains, branches, working hours, holidays |
| `/app/settings/users`, `/app/settings/teams`, `/app/settings/org-chart` | Users, teams, organogram |
| `/app/settings/roles` | Roles and permission matrix (View, Create, Edit, Delete, Export per module and per field), data scope (own, team, branch, all), masking |
| `/app/settings/routing` | Plain-language routing rules, priority, simulator, SLA and escalation |
| `/app/settings/pipelines` | Pipeline and stage editor, required fields, lost reasons |
| `/app/settings/fields` | Custom fields and light custom objects |
| `/app/settings/dispositions` | Call dispositions, scripts library |
| `/app/settings/scoring` | Lead scoring rules |
| `/app/settings/commission-rules` | Commission rules and slabs |
| `/app/settings/notifications` | Notification preferences and digests |
| `/app/settings/integrations` | Adapters: telephony, WhatsApp, SMS, email, portals, ads, maps, storage, e-sign, payments, LLM, calendar; status and logs |
| `/app/settings/api-keys`, `/app/settings/webhooks` | Public API keys, outbound webhooks, inbound webhook builder |
| `/app/settings/security` | 2FA policy, sessions and remote revoke, IP rules |
| `/app/settings/audit-log` | Searchable audit log |
| `/app/settings/data` | Consent and DPDP requests, retention rules, DND and opt-out lists, backups, trash (restore) |
| `/app/settings/billing` | Tenant plan (Super admin only) |
| `/app/admin/tenants` | Super admin (The Plugin): tenants, onboarding wizard, impersonate with audit |
| `/app/dev/playground` | Integrations Playground (fire mock events: 99acres lead, Meta lead, inbound call, missed call, WhatsApp reply, portal email); hidden unless `NODE_ENV=development` or flag |
| `/app/dev/perf` | Dev perf panel (route timings, query timings, Web Vitals) |
| `/app/help` | Help centre, shortcuts, what's new |

---

## 3. Portals `(portal)` under `/portal`

All portals: phone OTP login, mobile-first, `noindex`, Dynamic, PWA installable.

| Route | Screen |
|---|---|
| `/portal/login` | Phone + OTP (role detected from contact roles; picker if several) |
| **Owner and landlord** | |
| `/portal/owner` | Home: my listings with views, enquiries, visits this week, latest feedback |
| `/portal/owner/listings/{id}` | Listing analytics (website views, WhatsApp opens, portal enquiries, visits, feedback), offers |
| `/portal/owner/leases` | Lease status, rent schedule, deposit ledger, renewals |
| `/portal/owner/documents` | Documents and statements |
| `/portal/owner/maintenance` | Requests needing approval (approve estimate) |
| **Tenant and buyer** | |
| `/portal/me` | Home: shortlist, upcoming visits, tasks to do |
| `/portal/me/shortlist` | Saved and shared listings |
| `/portal/me/visits` | Visits (confirm, reschedule, feedback) |
| `/portal/me/documents` | Upload KYC and agreement documents |
| `/portal/me/payments` | Payment schedule, receipts (buyers), rent and deposit records (tenants) |
| `/portal/me/lease` | Lease, renewal, move-out checklist |
| `/portal/me/maintenance` | Raise and track maintenance (photos) |
| **Partner (co-broker, channel partner)** | |
| `/portal/partner` | Home: registrations, protection windows, leaderboard |
| `/portal/partner/listings` | Shared listings by visibility level |
| `/portal/partner/leads/new` | Register or submit a lead |
| `/portal/partner/passbook` | Brokerage passbook, invoices, payouts |
| `/portal/partner/kyc` | PAN, GST, bank details |
| `/portal/partner/events` | Broadcasts and events |

---

## 4. Kiosk `(kiosk)` under `/kiosk`

| Route | Screen |
|---|---|
| `/kiosk` | Tablet attract screen: welcome, "Tap to register", QR code for own phone; locked to kiosk device token |
| `/kiosk/register` | Self-registration: name, phone (OTP optional), Buy / Rent / Sell / Commercial, BHK, budget, localities, consent; target 20 seconds |
| `/kiosk/thanks` | Assigned agent card ("Meet Agent X, they will be with you shortly"), 3 matched listings sent on WhatsApp |
| `/k/{officeCode}` | QR target on the visitor's phone: same form, mobile layout |
| `/app/walk-ins/desk` | Front-desk mode (staff adds in 20 seconds), visitor log |

---

## 5. API routes `/api`

All Node runtime, region `bom1`, Zod-validated, rate-limited, idempotent where a provider retries. Inbound webhooks verify signatures and write the raw payload to `integration_events` before processing in a pg-boss job.

### 5.1 Inbound webhooks (lead capture and events)

| Route | Source |
|---|---|
| `POST /api/webhooks/portals/99acres` | 99acres lead push |
| `POST /api/webhooks/portals/magicbricks` | MagicBricks |
| `POST /api/webhooks/portals/housing` | Housing.com |
| `POST /api/webhooks/portals/nobroker` | NoBroker |
| `POST /api/webhooks/portals/squareyards` | Square Yards |
| `POST /api/webhooks/portals/{portal}` | Generic for Makaan, CommonFloor, Sulekha, Quikr |
| `POST /api/webhooks/email/inbound` | Parsed portal lead emails and tracking emails (Resend / SES inbound) |
| `GET, POST /api/webhooks/meta` | Meta Lead Ads (verify token GET, leadgen POST), click-to-WhatsApp referrals, Instagram comments and DMs |
| `POST /api/webhooks/google/lead-form` | Google Ads lead form extensions |
| `POST /api/webhooks/whatsapp/{provider}` | WhatsApp Cloud API, Gupshup, Interakt, AiSensy, Wati, Gallabox (messages, statuses, template status) |
| `POST /api/webhooks/telephony/{provider}` | Acefone, Exotel, MyOperator, Tata Smartflo, Knowlarity, MCUBE, Twilio (call events, recordings, IVR, missed calls) |
| `POST /api/webhooks/sms/{provider}` | MSG91 delivery reports, short-code inbound |
| `POST /api/webhooks/email/events` | Opens, clicks, bounces |
| `POST /api/webhooks/esign/{provider}` | Digio, Leegality |
| `POST /api/webhooks/payments/razorpay` | Token and booking payment status |
| `POST /api/webhooks/calendar/google` | Calendar push notifications |
| `POST /api/webhooks/custom/{hookId}` | Inbound webhook builder endpoints (per org, secret in path + HMAC) |

### 5.2 Public site and form endpoints

| Route | Purpose |
|---|---|
| `POST /api/forms/{formSlug}` | Website and embedded form submissions (also usable by external sites with API key or site key) |
| `GET /api/embed/form.js` | Embeddable form snippet loader |
| `POST /api/track/event` | First-party events (view, share open, WhatsApp click) with UTM and consent |
| `GET /api/search/suggest` | Locality, building, project autocomplete (edge-cached, no DB on hot path) |
| `POST /api/otp/send`, `POST /api/otp/verify` | Visitor and portal OTP (mock adapter in dev) |
| `GET /api/revalidate` | Not exposed; revalidation happens inside server actions and jobs |

### 5.3 Public REST API v1 (OpenAPI at `/api/v1/openapi.json`, docs at `/app/settings/api-keys`)

API key auth (`Authorization: Bearer pk_...`), scopes per key, cursor pagination, Zapier / Pabbly / Make compatible.

| Route | Methods |
|---|---|
| `/api/v1/leads` | GET (list, filter), POST (create with dedupe) |
| `/api/v1/leads/{id}` | GET, PATCH |
| `/api/v1/leads/{id}/activities` | GET, POST (note, call log) |
| `/api/v1/contacts`, `/api/v1/contacts/{id}` | GET, POST, PATCH |
| `/api/v1/listings`, `/api/v1/listings/{id}` | GET, POST, PATCH |
| `/api/v1/visits`, `/api/v1/visits/{id}` | GET, POST, PATCH |
| `/api/v1/tasks` | GET, POST |
| `/api/v1/deals` | GET, POST, PATCH |
| `/api/v1/leases` | GET |
| `/api/v1/users` | GET |
| `/api/v1/webhooks` | GET, POST, DELETE (outbound subscriptions) |
| `/api/v1/feeds/{portal}.xml` | Listing export feeds for portals (signed URL) |

### 5.4 Internal app endpoints

| Route | Purpose |
|---|---|
| `GET /api/realtime/sse` | SSE fallback realtime stream (when Supabase Realtime is unavailable) |
| `POST /api/uploads/sign` | Signed upload URLs (storage adapter) |
| `GET /api/exports/{jobId}` | Download finished export (permission-checked, audited) |
| `GET /api/pdf/{kind}/{id}` | Demand letter, cost sheet, invoice, receipt, brochure PDFs (signed, cached) |
| `GET /api/ics/{token}` | Calendar feed for agents |
| `POST /api/ai/{task}` | Streaming AI tasks (reply draft, summary, listing writer) |
| `GET /api/health` | Health check (DB, jobs, realtime) |

### 5.5 MCP server

| Route | Purpose |
|---|---|
| `POST /api/mcp` | Streamable HTTP MCP server. Read tools (search leads, get lead, list listings, report queries) and safe write tools (add note, create task, schedule visit draft, update requirement). Auth by API key with MCP scope; every call audited. No sending of messages without a human step. |

### 5.6 OG images

| Route | Purpose |
|---|---|
| `/property/[type]/[locality]/[slug]/opengraph-image` | Listing card image |
| `/areas/[locality]/opengraph-image` | Area guide |
| `/buildings/[slug]/opengraph-image` | Building |
| `/projects/[slug]/opengraph-image` | Project with MahaRERA number |
| `/blog/[slug]/opengraph-image` | Post |
| `/opengraph-image` | Default brand image |
