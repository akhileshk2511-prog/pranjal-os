# Phase 0 research: UI/UX, speed and motion

Status: research input for `design-system.md` and the Phase 1 architecture.
Date: 11 Dec 2026. Stack assumed: Next.js 16.4 App Router, React 19.3, Supabase (Postgres + Realtime), TanStack Query v5, shadcn/ui (Radix), Tailwind, Motion (formerly Framer Motion), hosted on Vercel.

Speed is the number one product requirement. This file turns that into concrete rules, tokens and budgets, each with a way to enforce and measure it.

---

## 0. Version check (what is current in Dec 2026)

| Topic | Current state | Source |
|---|---|---|
| Next.js | 16.4 (6 Oct 2026). Cache Components now recommended for every app and enabled by default in `create-next-app`. Becomes the default model in Next.js 17. | nextjs.org/blog/next-16-4 |
| Config flags | `cacheComponents: true` (top level, the old `experimental.cacheComponents` is invalid) plus `partialPrefetching: true`. | nextjs.org/blog/next-16-4, vercel.com/academy/nextjs-foundations/cache-components |
| Partial Prerendering | No longer a separate flag. PPR is the rendering behaviour of Cache Components: a static shell plus Suspense "holes" that stream at request time. | vercel.com/academy/nextjs-foundations/cache-components |
| Caching directives | `'use cache'` (shared), `'use cache: private'` (per user, kept in browser memory for the `stale` time), `'use cache: remote'` (Vercel Runtime Cache, shared across instances). `cacheLife(profile)` with `stale` / `revalidate` / `expire`; `cacheTag()` (max 128 tags per call, 256 chars each). | same |
| Invalidation | `updateTag(tag)`: Server Actions only, expires immediately, gives read-your-own-writes in the same round trip. `revalidateTag(tag, 'max')`: stale-while-revalidate, usable in Server Actions and Route Handlers. Single-argument `revalidateTag(tag)` is deprecated. | same, plus nextjs.org/blog/improving-navigation-experience-in-v0-with-nextjs-16-4 |
| New in 16.3/16.4 | Partial Prefetching; Instant Insights devtool (flags non-instant navigations); Navigation Inspector; `instant()` Playwright helper from `@next/playwright`; `ensureStatic = 'navigation' / 'prefetch' / 'shell'` (fails the build if dynamic content sneaks in); `navigation()` and `prefetch()` from `next/cache` to defer cached work; experimental `useOffline`; Turbopack Bundle Analyzer with route summary, snapshots and diffs; experimental Rust React Compiler. | nextjs.org/blog/next-16-3.md, nextjs.org/blog/next-16-4 |
| next/image | Next 16: `priority` is deprecated, use `preload` (plus `fetchPriority="high"`) or `loading="eager"`. `images.qualities` is required (default `[75]`). `minimumCacheTTL` default 14400 s (4 h). | nextjs.org/docs/app/api-reference/components/image |
| React | 19.3 (9 Sep 2026): `<ViewTransition>` and Fragment Refs are stable (DOM only). `addTransitionType` to tag transitions with a cause. Transitions now render independently (a slow one no longer blocks others). `<Activity>` gets Flight support and fixes. | react.dev/blog/2026/09/09/react-19-3 |
| View Transitions (browser) | Same-document: Baseline Newly Available since Firefox 144 (14 Oct 2025). Firefox's first implementation lacks transition types. Cross-document (`@view-transition`): Chrome/Edge 126+, Safari 18.2+, Firefox partial from 144; about 90 percent global usage. | web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available, caniuse.com/cross-document-view-transitions |
| Core Web Vitals | LCP good at or under 2.5 s (poor over 4 s); INP good at or under 200 ms (poor over 500 ms); CLS good at or under 0.1 (poor over 0.25). Judged at the 75th percentile of page views. | web.dev/articles/defining-core-web-vitals-thresholds |
| Sync engines | Zero 1.0 (Rocicorp, June 2026): Postgres only, works with Supabase via a publication-change hook; client bundle about 232 KB gzipped. | infoq.com/news/2026/06/zero-version-1 |

---

## 1. Why the fastest apps feel instant

### 1.1 Teardown

| Product | What makes it feel instant | What we copy |
|---|---|---|
| **Linear** | Local-first sync engine. Models live in an in-memory object pool (MobX observables), persisted per workspace in IndexedDB. Bootstraps fully once, then partially. Every edit mutates the local model immediately and queues a transaction (batched, cached in IndexedDB, sent as GraphQL mutations), rolled back on failure. Server broadcasts "delta packets" over WebSocket with a global monotonically increasing `lastSyncId`, so clients know exactly what they missed. Relations load lazily. Keyboard-first, Cmd+K everywhere, almost no transition animation on keyboard actions. | Optimistic local mutation with rollback; monotonic change cursor for reconnect catch-up; keyboard-first; lazy relations. |
| **Superhuman** | Explicit "100 ms rule" (under 100 ms is the threshold of feeling instantaneous; they aim for under 50 ms). Local database of mail in the browser, preloads and prerenders the threads you are likely to open next, minimal animations, shortcut hints shown in UI, Cmd+K command library. "Measure everything you want to make faster." | 50 ms feedback target, predictive preloading of the next likely record, visible shortcut hints. |
| **Vercel dashboard / v0** | Lighthouse 51 to 94 by removing repeated work in render (one helper ran 400+ times per render: 270 ms to 90 ms), memoising hot functions, lazy loading below-the-fold via IntersectionObserver, trimming third-party scripts. v0 (Oct 2026) uses Partial Prefetching: shared data in `'use cache: remote'`, personalised data in `'use cache: private'`, `updateTag()` after writes, intent-based prefetch (hover/focus/touch) for large grids because viewport prefetch on every card raised prefetch requests 2.9x. `instant()` Playwright tests lock in the result. | The whole Next.js recipe: cache tiers, intent prefetch for grids, viewport prefetch for small fixed nav, `instant()` tests in CI. |
| **Raycast** | Native app, fuzzy search ranked as you type, every action reachable from the keyboard, action panel (Cmd+K on a selected item) lists context actions with shortcuts. | Command palette with context actions on the selected row. |
| **Arc** | Command bar as primary navigation, spaces, very short spatial transitions that explain where things went (sidebar collapse, split view). | Motion only for spatial orientation, never decoration. |
| **Notion** | Local cache (SQLite in desktop, IndexedDB-like storage on web) so pages open from cache then reconcile; slash command menu; block placeholders that match final layout. | Open from cache first, reconcile later; inline slash or quick-add. |
| **Stripe Dashboard** | Dense but calm tables, stable column widths, filters as chips that update URL state, skeletons shaped exactly like content, global search with typed prefixes. Strong focus on no layout shift. | URL as state for filters; skeletons that match the final grid. |
| **Attio** | CRM built like a spreadsheet: virtualised grids, inline edit in cell, instant optimistic saves, keyboard navigation between cells, saved views. Closest analogue to our CRM. | Virtualised record tables with inline edit and saved views. |

Sources: github.com/Aslam97/reverse-linear-sync-engine (community reverse-engineering, not official), linear.app/now/scaling-the-linear-sync-engine, blog.superhuman.com/superhuman-is-built-for-speed, vercel.com/blog/how-we-made-the-vercel-dashboard-twice-as-fast, nextjs.org/blog/improving-navigation-experience-in-v0-with-nextjs-16-4. Raycast, Arc, Notion, Stripe and Attio notes are from product observation, not official engineering posts.

### 1.2 The common recipe

1. **Respond locally first.** Every user action gets visual feedback within one or two frames (under 50 ms), before any network call. This is optimistic UI.
2. **Have the data before the click.** Prefetch on intent (hover, focus, touchstart) or on viewport for small sets; keep a client cache so back/forward is free.
3. **Never block the whole screen.** Stream the shell, then fill holes; show stale data while revalidating instead of a spinner.
4. **Keyboard everything.** Command palette, single-key shortcuts, no animation on keyboard-triggered actions.
5. **Zero layout shift.** Reserved space for images, skeletons with the exact final dimensions, fonts with fallback metric overrides.
6. **Measure in CI and in the field.** Regressions are caught by tests, not by users.

### 1.3 Sync engine decision for Pranjal OS

- **Full local-first engine (Linear style, Zero, Replicache successor):** best feel, but Zero adds about 232 KB gzipped, needs a separate `zero-cache` service, has gaps (no array columns, limited rejected-update handling per early reviewers) and duplicates Supabase RLS logic. Overkill for a broker team of 5 to 30 users in Phase 1.
- **Recommended Phase 1:** TanStack Query as the client cache, with
  - optimistic mutations (`onMutate` snapshot, `setQueryData`, rollback `onError`, `invalidateQueries` `onSettled`),
  - `persistQueryClient` to IndexedDB for the CMS/PMS/CRM app so a reload opens from cache,
  - Supabase Realtime **Broadcast from Database** to push row changes and trigger targeted cache patches,
  - a monotonic `updated_at` / change cursor per table so a reconnecting tab fetches only what changed (borrowed from Linear's `lastSyncId`).
- **Revisit Zero** in Phase 2 only if the CRM grid (leads, follow-ups) needs offline edit or sub-50 ms cross-filtering over 50k+ rows.

---

## 2. Motion guidelines

### 2.1 What the references say

**Apple HIG (Motion, updated Sep 2025):** add motion purposefully, never for its own sake; make motion optional and never the only carrier of information; aim for brevity and precision in feedback; avoid motion on interactions that occur frequently; let people cancel motion and never make them wait for it; motion should follow the gesture (a view revealed by sliding down is dismissed by sliding up). Source: developer.apple.com/design/human-interface-guidelines/motion

**Material 3 tokens** (source: material-components-android docs/theming/Motion.md):

- Durations: short1 50, short2 100, short3 150, short4 200, medium1 250, medium2 300, medium3 350, medium4 400, long1 450, long2 500, long3 550, long4 600, extraLong1 to 4 = 700 to 1000 ms.
- Easing: standard `cubic-bezier(0.2, 0, 0, 1)`; standard decelerate `(0, 0, 0, 1)`; standard accelerate `(0.3, 0, 1, 1)`; emphasized decelerate `(0.05, 0.7, 0.1, 1)`; emphasized accelerate `(0.3, 0, 0.8, 0.15)`.
- Springs (M3 Expressive, damping ratio / stiffness): fast spatial 0.9 / 1400, default spatial 0.9 / 700, slow spatial 0.9 / 300; fast effects 1 / 3800, default effects 1 / 1600, slow effects 1 / 800. "Spatial" springs (position, size) may overshoot slightly; "effects" springs (opacity, colour) are critically damped.

**Design-engineering practice (Emil Kowalski's animation standards, used by Sonner and Vaul):** source raw.githubusercontent.com/emilkowalski/skills/main/skills/review-animations/STANDARDS.md

- Press feedback 100 to 160 ms; tooltips and small popovers 125 to 200 ms; dropdowns 150 to 250 ms; modals and drawers 200 to 500 ms. UI animation stays under 300 ms except sheets, modals, toasts.
- Default `ease-out`; `ease-in-out` for things moving on screen; `ease` for hover and colour; `linear` only for constant motion; never `ease-in` on UI.
- Curves: strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)`, strong ease-in-out `cubic-bezier(0.77, 0, 0.175, 1)`, iOS-like drawer `cubic-bezier(0.32, 0.72, 0, 1)`.
- Frequency rule: actions used 100+ times a day (shortcuts, command palette) get no animation; keyboard-initiated actions never animate; tens of times a day (hover, list navigation) get minimal motion; occasional (modals, toasts) get standard motion; rare (onboarding, first listing published) can delight.
- Never animate from `scale(0)`; start at `scale(0.95 to 0.97)` with `opacity: 0`. Press state `scale(0.97)`. Popovers scale from their trigger (`transform-origin` from Radix's `--radix-popover-content-transform-origin`); modals scale from centre.
- Gate hover motion behind `@media (hover: hover) and (pointer: fine)`.
- Stagger 30 to 80 ms per item. Blur for crossfade masking under 20 px.
- Animate only `transform` and `opacity` (plus `clip-path` where needed); never `width`, `height`, `top`, `left`, `margin`, `padding`.
- Prefer CSS transitions (interruptible) for state changes; JS springs for gesture-driven, interruptible motion.

### 2.2 Motion library (Motion for React)

- Bundle cost (motion.dev/docs/react-reduce-bundle-size): full `motion` component about 33 KB initial; `m` + `LazyMotion` just over 5 KB, plus `domAnimation` +24 KB (animations, variants, exit, tap/hover/focus) or `domMax` +38 KB (adds drag and layout). `useAnimate` mini is 3.3 KB (WAAPI only).
- Rule: the public site uses CSS and View Transitions only, no Motion on first load. The app shell uses `LazyMotion` with `domAnimation` loaded async; `domMax` only inside routes that need drag or layout animations (Kanban pipeline, photo reorder). Use `strict` on `LazyMotion` so a stray `motion.div` fails in dev.
- Accessibility: `<MotionConfig reducedMotion="user">` at the root (motion.dev/docs/react-accessibility). Transforms and layout animations are disabled under reduced motion; opacity and colour still animate.

### 2.3 View Transitions

- React 19.3 `<ViewTransition>` is stable and Next.js 16.4 ships React 19.3. Use it for:
  - listing card to listing detail hero (shared element via matching `name`),
  - list reorder or filter result changes in the app,
  - tab content swaps with `addTransitionType('forward' | 'back')` to pick direction.
- Same-document view transitions work in all three engines (Firefox 144+), but Firefox lacks transition types; design so the default crossfade is acceptable without types.
- Keep view transitions short (200 to 300 ms) and do not use them for keyboard-driven navigation inside the app (j/k, g+l). Wrap in `@media (prefers-reduced-motion: no-preference)` or set `::view-transition-group(*) { animation-duration: 0s }` under reduce.
- Images inside `<ViewTransition>` now suspend until loaded (React 19.3), so the target hero should be prefetched or have a blur placeholder to avoid a delayed transition.

### 2.4 Springs for drag

Gesture-driven elements (sheet drag-to-dismiss on mobile, Kanban card drag, photo carousel swipe, map bottom sheet) use springs so they inherit the finger's velocity and can be interrupted mid-flight. Convert M3 damping ratios to Motion's `stiffness` / `damping` with mass 1: `damping = 2 x ratio x sqrt(stiffness)`. See token table in the rules section.

### 2.5 prefers-reduced-motion

- Reduced motion means fewer and gentler animations, not none: keep opacity and colour fades (at or under 150 ms), remove translate, scale, parallax, auto-playing video, shimmer sweeps and view-transition morphs.
- Never convey state only through motion (Apple HIG): pair with text, icon or colour.
- Public-site hero video: poster image only under reduced motion and under `Save-Data`.

---

## 3. Performance

### 3.1 Core Web Vitals targets

Google's "good" thresholds (p75): LCP 2.5 s, INP 200 ms, CLS 0.1. Because our users are largely on mid-range Android over Indian 4G/5G, we set stricter internal targets (section 5.3) so that p75 lands comfortably inside "good".

### 3.2 Rendering and caching model (Next.js 16.4)

- Enable `cacheComponents: true` and `partialPrefetching: true` from day one (greenfield, no migration cost).
- **Public SEO site** (listings, locality pages, blog): everything in `'use cache'` with `cacheTag('listing:<id>')`, `cacheTag('locality:<slug>')`, `cacheLife('days')`. Add `export const ensureStatic = 'navigation'` to the public root layout so the build fails if a dynamic component (cookies, headers) sneaks in. On CMS publish, the Server Action calls `updateTag('listing:<id>')` for the editor's own view and `revalidateTag('locality:<slug>', 'max')` for list pages. Supabase-side changes (a webhook or database trigger) call a Route Handler that runs `revalidateTag(tag, 'max')`.
- **Not-yet-built listing pages:** with Cache Components ISR (16.3), pages not in `generateStaticParams` serve an instant shell to the first visitor and upgrade to fully prerendered in the background.
- **App (CMS/PMS/CRM):** dynamic by default. Shared reference data (localities, amenities, building master) in `'use cache: remote'`; per-user data (my tasks, settings) in `'use cache: private'` with short `stale`; volatile lists (leads, follow-ups) fetched client-side through TanStack Query with Realtime patches. Every dynamic read sits inside a `<Suspense>` with a layout-matched fallback.
- **Defer low-value work:** `await navigation()` before secondary panels (activity history, related listings) so they are not part of prefetch; `await prefetch()` for content that should only load on explicit prefetch.
- **Streaming:** keep above-the-fold content outside any slow Suspense boundary. One Suspense boundary per independent data source, not one per page.

### 3.3 Prefetching

- Small fixed navigation (sidebar, tabs, settings sections): default viewport prefetch.
- Large grids and lists (listing results, lead table): intent prefetch on hover, focus or touchstart (the v0 lesson: viewport prefetch on every card cost 2.9x the requests).
- Next-likely record (Superhuman): on a lead or listing detail, prefetch the next and previous rows in the current list so j/k is instant.
- TanStack Query: `queryClient.prefetchQuery` on the same intent events for client-fetched data; `staleTime` at least 30 s for lists so prefetched data is not refetched on mount.

### 3.4 Bundle budgets and CI enforcement

- **Turbopack Bundle Analyzer** (Next 16.4): route summary of largest client routes, table view, automatic snapshots and diffs, critical-path filtering. Use it for investigation. `@next/bundle-analyzer` is the older webpack-based plugin; with Turbopack as the default bundler prefer the built-in analyzer (see nextjs.org/docs/app/guides/package-bundling).
- **size-limit** (github.com/ai/size-limit) with **andresz1/size-limit-action** comments the size delta on every PR and fails CI when a limit is exceeded. Point it at the built route chunks (`.next/static/chunks/**`) grouped per entry (public shell, app shell, heaviest route).
- **Lighthouse CI** (`@lhci/cli` or `treosh/lighthouse-ci-action`): run against the Vercel preview URL on key templates (home, locality page, listing detail, app login, lead list) with `lighthouserc` assertions on LCP, TBT, CLS and `resource-summary` byte budgets. Lab only, so it is a regression guard, not the truth.
- **`instant()` Playwright tests** (`@next/playwright`): assert that key navigations render meaningful UI without waiting for network. These are the most direct guard for "feels instant".
- **Field data:** Vercel Speed Insights (or the `web-vitals` library with attribution sent to our own table) for real p75 LCP/INP/CLS per route, split by device class.

### 3.5 Image strategy (critical for a property site)

- `images.formats: ['image/avif', 'image/webp']`. AVIF is about 20 percent smaller than WebP but about 50 percent slower to encode on first request; both formats are cached separately (Next docs).
- `images.qualities: [50, 70, 85]` (required list in Next 16): 50 for thumbnails, 70 default, 85 for the listing hero and gallery lightbox.
- Always pass `sizes` matching the CSS layout (for example `(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw` for a 3-column grid); without it Next generates a full-viewport `srcset` and mobile downloads oversized images.
- LCP image (listing hero, home hero): `preload` + `fetchPriority="high"` + `loading="eager"`. Everything else lazy. Never more than one preloaded image per page.
- Placeholders: generate a tiny blurhash or 16 px base64 `blurDataURL` at upload time (store it in the `media` row) and use `placeholder="blur"`; static imports get it automatically.
- Storage: originals in Supabase Storage (Mumbai project). Either use the Next/Vercel optimizer with `remotePatterns` for the Supabase host, or a custom `loader` pointed at Supabase Image Transformations. Pick one, not both, to avoid double optimisation and double billing. Set `minimumCacheTTL` to 31 days and make image URLs content-addressed (hash in path) because the optimizer cache cannot be invalidated.
- Upload pipeline: strip EXIF (privacy, broker phone photos carry GPS), cap long edge at 2560 px, reject over 15 MB.
- Width and height (or `fill` with an aspect-ratio wrapper) on every image so CLS stays at 0.

### 3.6 List virtualisation

- TanStack Virtual for any list or table that can exceed about 100 rows (leads, listings admin, activity log, units in a building). Fixed row height (36 px dense, 44 px comfortable) wherever possible; `measureElement` only for genuinely variable rows. Overscan 8 to 10 rows.
- Keep row components memo-safe (React Compiler on) and avoid per-row context subscriptions; selection state lives in a store keyed by id.
- Server-side pagination with keyset (cursor) pagination, never `OFFSET` on large tables.

### 3.7 Postgres query budgets (Supabase)

- Point lookup by primary key or unique index: p95 under 5 ms server time.
- List query for a screen (indexed filter + order + limit 50): p95 under 25 ms.
- Search (trigram / full-text on listings, leads): p95 under 60 ms.
- Max 3 sequential DB round trips per request; parallelise the rest with `Promise.all` or a single RPC.
- RLS policies must use indexed columns and wrap `auth.uid()` as `(select auth.uid())` so it is evaluated once per statement, not per row.
- Measure with `pg_stat_statements`, Supabase Query Performance report and Performance Advisors; `EXPLAIN (ANALYZE, BUFFERS)` checked in PR for new queries on hot paths.

### 3.8 Region and latency for Mumbai users

- Vercel `bom1` is Mumbai (AWS ap-south-1) and is compute-capable; Vercel Functions default to `iad1` (Washington), so the region must be set explicitly. Functions should run in the same region as the database (vercel.com/docs/regions). Vercel has 126 PoPs that route over a private network to the nearest region.
- Supabase project in `ap-south-1` (Mumbai). With functions in `bom1` and the DB in ap-south-1, function-to-DB round trips are in the low single-digit milliseconds (same AWS region). A function left in `iad1` talking to a Mumbai DB would add roughly 180 to 220 ms per round trip (estimate based on typical India to US-East RTT), which would wreck every budget in this file.
- Use Fluid compute (default on Vercel) so warm instances are reused and cold starts are rare. Do not use the Edge runtime for routes that talk to Postgres: an edge location near the user that calls a Mumbai DB is no faster for Mumbai users and is slower for everyone else.
- Supabase Realtime and Auth endpoints live with the project in Mumbai, so the browser WebSocket for Mumbai users is a short hop.

### 3.9 Realtime fan-out with Supabase

- Limits (supabase.com/docs/guides/realtime/limits): Free 200 concurrent connections / 100 msgs per s; Pro and Team 10,000 connections / 2,500 msgs per s; 100 channels per connection; Broadcast payload up to 3,000 KB on Pro; raise on request.
- **Postgres Changes** runs on a single thread and checks every change against every subscriber's RLS (100 subscribers means 100 reads per insert); compute upgrades do not help much. Fine for prototypes, not for the main app.
- **Broadcast from Database** (`realtime.broadcast_changes` or `realtime.send` in an `AFTER` trigger, private channels authorised by RLS on `realtime.messages`): benchmarked at 80,000 concurrent users, median 46 ms, p95 132 ms. Lets us send only selected columns and route by topic.
- Pattern: one private channel per workspace scope (`org:<id>:leads`, `listing:<id>`), trigger sends a slim payload (`id`, `table`, `op`, `updated_at`, changed fields), client patches TanStack Query cache with `setQueryData` if the row is loaded, otherwise `invalidateQueries` on the matching key. Presence only for "who is viewing this lead" on detail pages.
- Reconnect: on channel `SUBSCRIBED` after a drop, fetch rows with `updated_at > lastSeen` for loaded queries (Linear-style catch-up).

---

## 4. Award-level design patterns (describe, do not copy)

### 4.1 Awwwards real estate (recent winners)

Recent real-estate Site of the Day and Site of the Month winners include Casa Momo (SOTD, 2 Dec 2026), Belgrade Arbor (SOTD, Oct 2026), Realevate (SOTD, Sep 2026), Sobha Privy Collection (SOTD, Sep 2026, an Indian developer) and ERA Residence (SOTM, Aug 2026). The category is dominated by tags such as Big Background Images, Scrolling, Storytelling, Parallax and Typography (awwwards.com/inspiration_search/real-estate). Recurring patterns in this genre:

- **Full-bleed photography with editorial typography:** large serif or tight sans display type over a single strong image, generous whitespace, few colours.
- **Scroll-driven storytelling:** the page is a narrative (location, lifestyle, plans, amenities, contact) with section pinning and image reveals via `clip-path`.
- **Floor plans and unit pickers as interactive diagrams:** hover a unit to see area, price band, availability.
- **Map as a first-class section:** neighbourhood landmarks, commute times, not just a pin.
- **Restraint at the conversion point:** one primary CTA (enquire, book a visit), sticky on mobile.

Caveat for us: award sites often trade speed for spectacle (heavy WebGL, long preloaders, scroll hijacking). Pranjal is a broker with many listings, not a single-project developer microsite, and SEO plus speed come first. We borrow the editorial look (big imagery, confident type, restraint) and reject preloaders, scroll-jacking and WebGL on listing pages. Scroll-driven reveals are allowed only on the brand story page, using CSS scroll-driven animations (no JS), disabled under reduced motion.

### 4.2 Listing and dashboard patterns (Mobbin-style, from product observation)

Public site:
- Search-first home: locality / building / budget / BHK in one compact bar, recent and popular localities as chips.
- Results: split list and map on desktop, list with a "map" toggle on mobile; filter chips that write to the URL; result count updates live; sort as a single dropdown.
- Listing card: 4:3 photo with swipeable mini gallery, price per month or total with Indian formatting (lakh, crore), BHK, carpet area, building, locality, a single "WhatsApp" or "Enquire" action; save (heart) with optimistic toggle.
- Listing detail: hero gallery (grid of 1 large + 4 small on desktop, full-width swipe on mobile), sticky enquiry card on desktop, sticky bottom bar on mobile, key facts as an icon grid, map and nearby, similar listings.
- Trust layer (important for Pranjal's reputation context): founders' faces, years in Andheri West, review count, RERA details where applicable.

App (CMS / PMS / CRM):
- Left sidebar with workspace sections, collapsible; top bar with global search (Cmd+K).
- Record tables with saved views, column chooser, inline cell edit, bulk select with a floating action bar.
- Detail as a side sheet over the list (keeps context, j/k to move between records), full page only on deep work.
- Pipeline as a Kanban (lead stages) with drag between columns, counts and value per column.
- Activity timeline on every record (calls, WhatsApp, visits, notes) with quick-add composer.
- Empty states that teach the next action, not illustrations for their own sake.

---

## 5. Rules for design-system.md

These are the normative rules to copy into `design-system.md`. Every number has an owner (a token, a lint rule, a test or a dashboard).

### 5.1 Motion tokens

**Durations** (CSS custom properties, mirrored in a TS `motion.ts` for Motion):

| Token | Value | Use |
|---|---|---|
| `--duration-0` | 0 ms | Keyboard-triggered actions, command palette open/close, j/k row moves, anything used 100+ times a day |
| `--duration-micro` | 100 ms | Press feedback, checkbox and switch, colour and background changes |
| `--duration-fast` | 150 ms | Tooltip, hover card, dropdown and popover exit, toast exit, reduced-motion fades |
| `--duration-base` | 200 ms | Dropdown and popover enter, tabs content, accordion, inline validation |
| `--duration-moderate` | 250 ms | Dialog enter, side sheet exit, view transition for in-app list changes |
| `--duration-slow` | 300 ms | Side sheet and mobile bottom sheet enter, listing card to detail view transition |
| `--duration-toast` | 400 ms | Toast enter (Sonner default style) |
| `--duration-showcase` | 500 to 700 ms | Public site only: brand story section reveals, first-visit hero. Never in the app |

Rule: exits are one step faster than enters (for example dialog enters at 250, exits at 150). Nothing in the app exceeds 300 ms except toasts.

**Easings:**

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Default for anything entering or exiting |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Elements moving or resizing on screen |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | M3 standard; view transitions, tab indicator |
| `--ease-emphasized-decelerate` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Large surfaces entering (sheets, hero) |
| `--ease-emphasized-accelerate` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | Large surfaces leaving |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Mobile bottom sheet and drawer (iOS-like) |
| `--ease-hover` | `ease` | Hover and colour only |
| `--ease-linear` | `linear` | Progress bars, marquee, skeleton shimmer |

Banned: `ease-in` on any UI element.

**Springs** (Motion, mass 1; M3 ratio converted with damping = 2 x ratio x sqrt(stiffness)):

| Token | Motion config | Use |
|---|---|---|
| `spring.snappy` | `{ type: 'spring', stiffness: 1400, damping: 67 }` (M3 fast spatial) | Toggles, small layout shifts, chip add/remove |
| `spring.default` | `{ type: 'spring', stiffness: 700, damping: 48 }` (M3 default spatial) | Kanban card settle, sheet snap points, reorder |
| `spring.gentle` | `{ type: 'spring', stiffness: 300, damping: 31 }` (M3 slow spatial) | Large panels, map bottom sheet |
| `spring.effects` | `{ type: 'spring', stiffness: 1600, damping: 80 }` (M3 default effects, critically damped) | Opacity or scale tied to a gesture |
| `spring.drag` | `{ type: 'spring', bounce: 0.15, visualDuration: 0.3 }` and pass gesture velocity | Drag-to-dismiss, swipe gallery, drag release |

**Transform rules:** enter from `opacity: 0; scale: 0.96` (popovers) or `translateY(8px)` (toasts, sheets use full translate). Never `scale(0)`. Press: `scale(0.97)` at `--duration-micro`. Popovers use Radix's transform-origin variable; dialogs scale from centre. Stagger lists 40 ms per item, max 8 items staggered, rest appear together. Animate only `transform`, `opacity`, `clip-path`, `filter: blur(<= 4px)`.

**Reduced motion:** `<MotionConfig reducedMotion="user">` at root; Tailwind `motion-safe:` / `motion-reduce:` variants; under reduce, all transforms, parallax, shimmer and view-transition morphs become 150 ms opacity fades or nothing. Autoplay video shows its poster.

**Library rules:** public site uses CSS transitions, CSS scroll-driven animations and `<ViewTransition>` only (zero Motion JS on first load). App uses `m` + `LazyMotion` (`domAnimation`, loaded async, `strict`); `domMax` only in routes with drag or layout animation. shadcn/ui `data-[state=open]` animations are rewritten to use the tokens above.

### 5.2 Interaction patterns

**A. Optimistic mutation + undo (default for every write in the app)**

1. On action, update the UI in the same frame (TanStack Query `onMutate`: `cancelQueries`, snapshot, `setQueryData`). Target: visual change under 50 ms.
2. Generate a client UUID / idempotency key for creates so retries are safe and the optimistic row keeps its id.
3. Send via Server Action or Supabase RPC. On success, reconcile with the returned row; on `onSettled` invalidate only the affected keys. If the server also caches the page, the Server Action calls `updateTag()`.
4. On error: roll back to the snapshot, show a toast with the reason and a Retry action. Never silently drop.
5. Destructive actions (delete lead, archive listing, unpublish): no confirm dialog. Apply optimistically, soft delete (`deleted_at`), show a toast with **Undo** for 6 s (pausable on hover/focus, reachable with `Cmd+Z` / `Ctrl+Z`). Only irreversible operations with outside effects (sending a WhatsApp broadcast, publishing to portals, deleting media permanently) get a confirm step.
6. Realtime echo from Broadcast is de-duplicated by `id` + `updated_at` so the user's own change does not flicker.

**B. Prefetch**

- `<Link>` default prefetch for sidebar, tabs and other small fixed navigation.
- Intent prefetch (hover with 50 to 80 ms debounce, `focus`, `touchstart`) for grid and table items, via a shared `PrefetchLink` wrapper that toggles `prefetch={true}` and calls `queryClient.prefetchQuery` for client data.
- On a detail view, prefetch the next and previous record of the current list.
- Public listing grid: viewport prefetch of the shell only; full detail prefetched on intent.
- Every key navigation has an `instant()` Playwright test.

**C. Loading and skeleton rules**

- Prefer cached or stale data over any loading state (stale-while-revalidate everywhere).
- No full-page spinners. Ever. Spinners only inside a button that is pending, and the button keeps its width.
- A skeleton appears only if data takes longer than 150 ms (delay), and once shown stays at least 300 ms (avoid flash).
- Skeletons match final layout exactly: same heights, same grid, same number of rows as the page size (or last known count). CLS from skeleton to content must be 0.
- Skeleton shimmer is a `linear` 1.5 s sweep, disabled under reduced motion (static block instead).
- Suspense boundaries are drawn around independent data regions; the page title, filters and actions are never inside a slow boundary.
- Background refetches show at most a 2 px progress bar or a subtle "updated" dot, never a skeleton.

**D. Keyboard and focus**

- `Cmd+K` / `Ctrl+K` opens the command palette (shadcn `Command`, cmdk) from anywhere: navigate, create (new lead, new listing), search records, run actions on the selected record. Opens with no animation.
- `/` focuses the current list's search. `?` shows the shortcut sheet.
- Lists and tables: `j` / `k` move selection, `Enter` opens, `Esc` closes the side sheet and returns focus to the row, `x` selects, `e` edits inline, `g` then `l` goes to Leads, `g` then `p` to Properties.
- Shortcut hints are shown in tooltips and menus (Superhuman pattern).
- Keyboard-triggered actions never animate (`--duration-0`).
- Focus ring: 2 px solid brand-blue outline with 2 px offset, `:focus-visible` only, never removed. Contrast at least 3:1 against adjacent colours.
- Dialogs and sheets trap focus and restore it to the trigger on close (Radix default, do not override). Toasts with actions are reachable via a landmark shortcut (Sonner's `Alt+T`).
- Tables use roving tabindex (one tab stop per grid); inline edit commits on `Enter`, cancels on `Esc`.
- Every interactive target is at least 24 x 24 px (WCAG 2.2), 44 x 44 px on touch layouts.
- Skip link to main content on the public site.

**E. Layout stability**

- Every image has width and height or an aspect-ratio box. Every ad-free, embed-free page targets CLS 0.
- Fonts via `next/font` (self-hosted, subset to Latin plus Devanagari only if used), `display: swap` with metric-adjusted fallback. Brand fonts are Poppins and Courier Prime: ship at most three Poppins weights (400, 600, 800) and one Courier Prime weight.
- Reserve space for async UI (banners, toasts overlay rather than push content).

### 5.3 Performance budgets

| Budget | Target | Enforced by | Measured by |
|---|---|---|---|
| LCP, public pages, mobile p75 | at or under 2.0 s (Google good is 2.5 s) | Lighthouse CI assertion on preview (`largest-contentful-paint` at or under 2500 ms lab, throttled mobile) | Vercel Speed Insights / `web-vitals` RUM, p75 per route, weekly review |
| INP, all pages, p75 | at or under 150 ms (Google good is 200 ms) | Lighthouse CI TBT at or under 200 ms; React Compiler on; no long tasks over 50 ms in Playwright trace for key flows | RUM with `web-vitals` attribution (logs the slow element and script) |
| CLS, p75 | at or under 0.05 (Google good is 0.1) | Lighthouse CI `cumulative-layout-shift` at or under 0.05; lint rule requiring width/height or `fill` on `next/image` | RUM |
| TTFB, public pages from Mumbai | at or under 400 ms p75 (static shell from CDN) | `ensureStatic = 'navigation'` on public layouts (build fails otherwise) | RUM TTFB, Vercel Observability |
| First-load JS, public route | at or under 120 KB gzipped | size-limit in CI (fails PR), size-limit-action comment | Turbopack Bundle Analyzer snapshots |
| First-load JS, app shell | at or under 180 KB gzipped; any single route adds at most 60 KB | size-limit groups per route | Bundle Analyzer diffs |
| Motion JS on public first load | 0 KB | size-limit entry plus ESLint `no-restricted-imports` for `motion/react` under `app/(public)` | Bundle Analyzer |
| Fonts | at or under 3 files, at or under 90 KB woff2 total | size-limit entry for font assets | Lighthouse `resource-summary` |
| LCP hero image | at or under 120 KB AVIF at 1080 w; one `preload` per page | Lighthouse `resource-summary` image budget; upload pipeline caps | Speed Insights LCP element attribution |
| Navigation to prefetched route | meaningful UI with no network wait | `instant()` Playwright tests in CI for top 10 navigations | Next DevTools Instant Insights in dev |
| Interaction feedback (click to visible change) | under 50 ms; server confirmation p95 under 300 ms | Optimistic pattern required in code review checklist; Playwright timing assertions on key mutations | Custom RUM mark around mutations (`performance.mark`) |
| Server Action / RPC latency | p95 under 300 ms, p50 under 120 ms from `bom1` | Function region pinned to `bom1` in `vercel.json` / config (CI check) | Vercel Observability per function |
| Postgres query time | PK lookup p95 under 5 ms; list p95 under 25 ms; search p95 under 60 ms; max 3 sequential round trips per request | `EXPLAIN ANALYZE` review on new hot-path queries; Supabase Performance Advisors clean before release | `pg_stat_statements`, Supabase Query Performance report, weekly |
| Realtime event to UI | p95 under 500 ms | Broadcast from Database only (no Postgres Changes on hot tables) | Client timestamp diff logged on sample of events |
| Long lists | any list that can exceed 100 rows is virtualised | Code review checklist plus a Playwright check that DOM row count stays under 150 on a 1,000-row fixture | React Profiler in dev |
| Lighthouse score (lab, mobile) | Performance at least 95 on public templates; at least 90 on app login | Lighthouse CI `categories:performance` assertion | LHCI history |

**How the CI pipeline runs (per PR):** build, size-limit (fail on breach), deploy preview, Lighthouse CI against five template URLs (3 runs, median, fail on breach), Playwright suite including `instant()` navigation tests and mutation timing, Supabase migration lint plus advisors. Field data (Speed Insights, RUM table) is reviewed weekly; any route whose p75 leaves "good" becomes a P1 bug.

---

## Sources

- Next.js 16.4 release: https://nextjs.org/blog/next-16-4
- Next.js 16.3 release (Instant Navigations, Partial Prefetching, `instant()`): https://nextjs.org/blog/next-16-3
- v0 navigation case study: https://nextjs.org/blog/improving-navigation-experience-in-v0-with-nextjs-16-4
- Cache Components course: https://vercel.com/academy/nextjs-foundations/cache-components
- next/image API: https://nextjs.org/docs/app/api-reference/components/image
- React 19.3: https://react.dev/blog/2026/09/09/react-19-3
- View Transitions Baseline: https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available
- Cross-document view transitions support: https://caniuse.com/cross-document-view-transitions
- Core Web Vitals thresholds: https://web.dev/articles/defining-core-web-vitals-thresholds
- Linear sync engine (talk announcement): https://linear.app/now/scaling-the-linear-sync-engine
- Linear sync engine reverse-engineering (unofficial): https://github.com/Aslam97/reverse-linear-sync-engine
- Superhuman 100 ms rule: https://blog.superhuman.com/superhuman-is-built-for-speed/
- Vercel dashboard speed work: https://vercel.com/blog/how-we-made-the-vercel-dashboard-twice-as-fast
- Zero 1.0: https://infoq.com/news/2026/06/zero-version-1
- Apple HIG Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- Material 3 motion tokens: https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md
- Animation standards (Emil Kowalski): https://raw.githubusercontent.com/emilkowalski/skills/main/skills/review-animations/STANDARDS.md
- Motion bundle size: https://motion.dev/docs/react-reduce-bundle-size
- Motion accessibility: https://motion.dev/docs/react-accessibility
- Vercel regions: https://vercel.com/docs/regions
- Supabase Realtime limits: https://supabase.com/docs/guides/realtime/limits
- Supabase Realtime benchmarks: https://supabase.com/docs/guides/realtime/benchmarks
- Broadcast from Database: https://supabase.com/blog/realtime-broadcast-from-database
- TanStack Query optimistic updates: https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates
- size-limit: https://github.com/ai/size-limit
- Lighthouse CI action: https://github.com/treosh/lighthouse-ci-action
- Awwwards real estate: https://www.awwwards.com/inspiration_search/real-estate/
