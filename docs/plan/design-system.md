# Design system: Pranjal OS

The rules every screen follows. Built from the master prompt Section 5, `docs/research/ux-speed-motion.md` (Section 5 "Rules for design-system.md"), `docs/research/crm-pms-ux.md` and `docs/research/websites.md`. Tokens live in `src/styles/tokens.css` (Tailwind v4 `@theme`) and `src/lib/motion.ts`. A screen is not done until it passes the design review checklist at the end of this file.

Feel: premium but warm and local. Compass and Sotheby's clarity, Property Finder speed, Indian specifics. As smooth as Linear.

---

## 1. Brand assets and logo rules

Files (copied from `brand-assets/` to `public/brand/` in M1):

| File | Use |
|---|---|
| `PranjalProperties_logo_full.png` (2172 x 724) | Website header, footer, PDFs (demand letters, invoices, cost sheets), email header, login screen, kiosk |
| `PranjalProperties_icon_P.png` (1274 x 1235) | Favicon source, app sidebar collapsed state, PWA icons, watermark, loaders, OG image corner |
| `ThePlugin_logo.png` | "Built by The Plugin" in admin footer and Super admin screens only |
| `ThePlugin_icon.png` | Super admin tenant switcher |

Rules:
1. Never redraw, recolour, stretch, crop, rotate, add effects to or re-typeset the logo. Scale proportionally only (`object-fit: contain`, fixed height, auto width).
2. The crimson wordmark sits on white or very light backgrounds only (`canvas`, `neutral-50`, `brand-blue-50`). On dark surfaces (admin dark mode, dark hero overlays) use the "P" icon alone on a white rounded tile, never the full wordmark.
3. Minimum sizes: full logo 120 px wide on screen, 30 mm in print; icon 20 px.
4. Clear space: at least the height of the "P" bowl (about 25 percent of logo height) on all sides.
5. Generate derived raster sizes (favicon 32, 180 apple-touch, 192 and 512 PWA, 1200 x 630 OG) with `sharp` at build from the originals; commit the outputs. Optimise to WebP or PNG without colour change.
6. Watermark on listing photos uses the icon at 8 percent opacity, bottom right, 6 percent of image width. Never the wordmark.

### The "P" spiral motif

Used sparingly as a quiet signature, never as decoration on every surface.
- **Loader**: the icon with a 1.2 s linear rotation of a thin brand-blue arc around it (not the logo itself rotating). Only used for page-level waits over 1 s (rare, since skeletons are the default). Reduced motion: static icon plus "Loading" text.
- **Empty states**: a line-art trace of the spiral (SVG, `neutral-300` stroke, 1.5 px) at 64 to 96 px above the empty-state message.
- **Section dividers on the public site**: a 24 px spiral glyph centred on a 1 px `line` rule between major home page sections (at most 2 per page).
- **Success micro-interaction**: the spiral arc completes into a check (300 ms) for "Visit booked" and "Deal won".
- The SVG trace is drawn by us from the icon's geometry for these uses only; the logo files themselves are never altered.

---

## 2. Colour

### 2.1 Core tokens (from the logo, master prompt Section 5)

| Token | Hex | Use |
|---|---|---|
| `brand-blue` (`brand-600`) | #015DA1 | Primary buttons, links, active nav, focus rings, map pins. 6.81:1 on white |
| `brand-blue-700` | #014A80 | Hover and pressed |
| `brand-blue-50` | #EAF3FA | Tinted backgrounds, selected rows |
| `brand-crimson` (`crimson-600`) | #A10129 | Accent only: price highlights, "New", "Exclusive", key badges, wordmark. 8.23:1 on white. Never for errors |
| `ink` (`neutral-900`) | #0E1726 | Headings, body text. 17.96:1 on white |
| `slate` (`neutral-500`) | #5B6675 | Secondary text, placeholder text. 5.83:1 on white, 5.49:1 on `canvas-alt` |
| `line` (`neutral-200`) | #E6E9EE | Borders and dividers (decorative, not relied on for meaning) |
| `canvas` | #FFFFFF | Page and card background |
| `canvas-alt` (`neutral-50`) | #F7F8FA | App background, alternating sections |
| `success` | #1E9E6A | Fills, icons, chart marks (3.41:1, not for small text) |
| `warning` | #D98B00 | Fills and icons only (2.75:1) |
| `danger` | #D93A3A | Fills, icons, large text (4.55:1) |
| `info` | #2F80ED | Fills and icons (3.87:1) |

Text-safe status variants (all at least 4.5:1 on white, verified):

| Token | Hex | Contrast on white |
|---|---|---|
| `success-text` | #137A50 | 5.35 |
| `warning-text` | #8F5B00 | 5.73 |
| `danger-text` | #C42F2F | 5.53 |
| `info-text` | #1F6FD6 | 4.88 |

Status badges use a 10 percent tint background (`color-mix(in oklab, var(--success) 12%, white)`) with the `-text` variant for label text and an icon, so meaning never relies on colour alone.

### 2.2 Scales

**Brand blue**

| Step | Hex | Notes |
|---|---|---|
| 50 | #EAF3FA | Selected row, tinted panels |
| 100 | #D3E6F4 | Hover on tinted surfaces |
| 200 | #A8CDE9 | Disabled primary background |
| 300 | #6FAEDB | Map cluster rings, chart light |
| 400 | #2F7DC0 | Hover link on dark tints (4.36:1 on white, large text only) |
| 500 | #0A6DB3 | Secondary emphasis (5.45:1) |
| 600 | #015DA1 | Base `brand-blue` |
| 700 | #014A80 | Hover and pressed |
| 800 | #013A65 | Dark headers on light pages |
| 900 | #022B4B | Deepest brand ink |
| 950 | #011B30 | Dark mode base derivation |

**Crimson** (accent only)

| Step | Hex |
|---|---|
| 50 | #FBEAEE |
| 100 | #F5CCD6 |
| 500 | #C4123F |
| 600 | #A10129 (base) |
| 700 | #820121 |

**Neutral**

| Step | Hex | Use |
|---|---|---|
| 0 | #FFFFFF | Canvas |
| 25 | #FBFCFD | Raised hover on white |
| 50 | #F7F8FA | Canvas alt |
| 100 | #EEF1F4 | Skeleton base, table header |
| 200 | #E6E9EE | `line` |
| 300 | #C9CED6 | Strong borders, input border (inputs also have a 3:1 rule below) |
| 400 | #8A94A3 | Icons in disabled state, input border (3.07:1, meets 3:1 for UI components) |
| 500 | #5B6675 | `slate` secondary text |
| 600 | #475263 | Strong secondary text |
| 700 | #333D4D | Body text alt |
| 800 | #1F2937 | Tooltip background |
| 900 | #0E1726 | `ink` |

Input borders use `neutral-400` (#8A94A3, 3.07:1) to meet WCAG 1.4.11 non-text contrast. Card borders use `line` because cards are also separated by background or shadow.

### 2.3 Dark mode (admin only)

Navy surfaces derived from brand-blue 950. Public site is light only at launch.

| Token | Hex | Notes |
|---|---|---|
| `bg` | #0B1A2E | App background |
| `surface` | #11233B | Cards, panels, sidebar |
| `surface-raised` | #16304F | Popovers, menus, hovered rows |
| `line` | #22406A | Borders |
| `text` | #E6EDF5 | 14.81:1 on `bg` |
| `text-muted` | #94A3B8 | 6.82:1 on `bg` |
| `primary` | #4A9BDB | Links, active nav, focus ring (5.83:1 on `bg`). `#015DA1` fails on navy (2.56:1) so it is never used as foreground in dark mode |
| `primary-fg` | #0B1A2E | Text on primary buttons (5.83:1) |
| `primary-hover` | #6CB4EA | 7.79:1 |
| `accent` (crimson in dark) | #E9707A | 5.88:1 on `bg` |
| `success` | #4CC08F | 7.69:1 |
| `warning` | #F2B84B | 9.77:1 |
| `danger` | #F07A7A | 6.47:1 |
| `info` | #6CB4EA | 7.79:1 |

Mode switch: system default, user override in profile. Implemented with a `.dark` class on `<html>` set before paint (inline script) to avoid a flash.

### 2.4 Chart palette

Categorical series in fixed order. Every mark is at least 3:1 against its background (WCAG 1.4.11). Charts always have direct labels or a legend plus a table view; colour is never the only encoding.

| Order | Light (on #FFFFFF) | Contrast | Dark (on #0B1A2E) | Contrast |
|---|---|---|---|---|
| 1 | #015DA1 brand blue | 6.81 | #4A9BDB | 5.83 |
| 2 | #2BA3A8 teal | 3.04 | #2BA3A8 | 5.75 |
| 3 | #B06F00 amber | 4.10 | #F2B84B | 9.77 |
| 4 | #6E56CF violet | 5.39 | #9C8AE6 (verify in CI) | pending |
| 5 | #A10129 crimson | 8.23 | #E9707A | 5.88 |
| 6 | #5B6675 slate | 5.83 | #94A3B8 | 6.82 |
| 7 | #2A86C4 sky | 3.96 | #6CB4EA | 7.79 |
| 8 | #1E9E6A green | 3.41 | #4CC08F | 7.69 |

Sequential (heatmaps, ₹/sq ft maps): brand-blue 50 to 900. Diverging (price change): `danger` to `neutral-100` to `success`. Positive and negative numbers always also carry a sign and an arrow icon. Pipeline stage colours come from the stage editor but must pick from this palette.

A unit test (`tests/unit/contrast.test.ts`) asserts every pairing in this section so token edits cannot regress contrast.

---

## 3. Typography

Fonts via `next/font/google` (self-hosted, `display: swap`, metric-adjusted fallbacks, Latin subset; Devanagari subset added when hi and mr ship using Noto Sans Devanagari):
- **Headings**: Plus Jakarta Sans, weights 600, 700, 800.
- **Body and UI**: Inter (variable), weights 400, 500, 600.
- **Numbers**: Inter with `font-variant-numeric: tabular-nums` (`.tnum` utility) for prices, areas, tables, KPIs, timers.
- Budget: at most 4 font files on any route, total at most 90 KB woff2.

### Scale (rem at 16 px root)

| Token | Size / line height | Weight | Font | Use |
|---|---|---|---|---|
| `display-xl` | 3.5rem / 1.05 (56 px), mobile 2.5rem | 800 | Jakarta | Public home hero |
| `display` | 2.75rem / 1.1 (44 px), mobile 2rem | 800 | Jakarta | Public page heroes |
| `h1` | 2rem / 1.2 (32 px), mobile 1.625rem | 700 | Jakarta | Page titles |
| `h2` | 1.5rem / 1.25 (24 px) | 700 | Jakarta | Section titles |
| `h3` | 1.25rem / 1.3 (20 px) | 600 | Jakarta | Card titles, panel titles |
| `h4` | 1.0625rem / 1.35 (17 px) | 600 | Jakarta | Sub-sections |
| `body-lg` | 1.125rem / 1.6 (18 px) | 400 | Inter | Public long-form (guides, blog) |
| `body` | 1rem / 1.55 (16 px) | 400 | Inter | Default public and forms |
| `ui` | 0.875rem / 1.45 (14 px) | 400 / 500 | Inter | Admin default text, tables |
| `ui-sm` | 0.8125rem / 1.4 (13 px) | 500 | Inter | Meta, chips, secondary table cells |
| `caption` | 0.75rem / 1.35 (12 px) | 500 | Inter | Timestamps, labels on charts. Minimum size anywhere |
| `price-xl` | 2rem / 1.1 | 700 | Jakarta, tabular | Listing detail price |
| `price` | 1.25rem / 1.2 | 700 | Jakarta, tabular | Card price |
| `kpi` | 1.75rem / 1.1 | 700 | Inter tabular | Dashboard stat tiles |

Rules: sentence case for all headings and buttons. Letter spacing `-0.02em` on display and h1, `-0.01em` on h2, 0 otherwise. Maximum line length 72 characters for long-form. Inputs are 16 px on mobile to prevent iOS zoom.

---

## 4. Space, shape, elevation, layout

**Spacing** (4 px base): `0, 0.5 (2), 1 (4), 1.5 (6), 2 (8), 3 (12), 4 (16), 5 (20), 6 (24), 8 (32), 10 (40), 12 (48), 16 (64), 20 (80), 24 (96)`. Admin density: 8 px rhythm inside components, 16 to 24 px between groups. Public: 64 to 96 px between home sections on desktop, 40 to 48 px on mobile.

**Radii**

| Token | Value | Use |
|---|---|---|
| `radius-xs` | 4 px | Chips inside tables, kbd |
| `radius-sm` | 8 px | Inputs, buttons, badges |
| `radius-md` | 12 px | Cards, popovers, menus |
| `radius-lg` | 16 px | Listing cards, dialogs, sheets, image containers |
| `radius-xl` | 24 px | Public hero search box, feature panels |
| `radius-full` | 9999 px | Avatars, pills, toggles |

**Shadows** (subtle, cool tinted from ink)

| Token | Value | Use |
|---|---|---|
| `shadow-xs` | `0 1px 2px rgb(14 23 38 / 0.06)` | Inputs, table header sticky |
| `shadow-sm` | `0 1px 3px rgb(14 23 38 / 0.08), 0 1px 2px rgb(14 23 38 / 0.04)` | Cards at rest |
| `shadow-md` | `0 4px 12px rgb(14 23 38 / 0.08), 0 2px 4px rgb(14 23 38 / 0.04)` | Card hover, popovers, menus |
| `shadow-lg` | `0 12px 32px rgb(14 23 38 / 0.12), 0 4px 8px rgb(14 23 38 / 0.04)` | Sheets, dialogs, command palette |
| `shadow-focus` | `0 0 0 2px #FFFFFF, 0 0 0 4px #015DA1` | Focus ring (box-shadow form where outline clips) |

Dark mode replaces shadows with a 1 px `line` border plus `surface-raised` background; shadows at 0.4 alpha of #000.

**Borders**: 1 px `line` everywhere. 2 px only for focus and selected card outline (`brand-blue`).

**Z-index**

| Token | Value |
|---|---|
| `z-base` | 0 |
| `z-sticky` | 10 (table headers, filter bars, sticky CTA bar) |
| `z-header` | 20 (site header, admin top bar) |
| `z-sidebar` | 30 |
| `z-panel` | 40 (detail panel, map drawer) |
| `z-overlay` | 50 (sheet and dialog backdrop) |
| `z-modal` | 60 (dialog, sheet, command palette) |
| `z-popover` | 70 (menus, popovers, tooltips inside modals) |
| `z-toast` | 80 |
| `z-devtools` | 90 (dev perf panel) |

**Breakpoints** (mobile first, Tailwind v4 defaults kept): `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`. Kiosk targets 1024 to 1366 tablet landscape. Agent PWA targets 360 to 430 wide.

**Grid**
- Public: 12 columns, max content width 1280 px, gutters 24 px (16 px mobile), side padding 16 / 24 / 32 px. Listing grids: 1 column mobile, 2 at `md`, 3 at `lg`, 4 at `2xl` (not in split map view). Map split: list 7 columns (min 560 px), map 5 columns, sticky.
- Admin shell: sidebar 248 px (collapsed 64 px, still showing labels on hover tooltip and a visible label row at the top for the active section), top bar 56 px, content fluid, detail panel 560 px (resizable 440 to 880, remembered per user), full-page records use a 3-column layout: facts 320 px, timeline fluid, related 360 px.
- Touch targets: 44 x 44 px minimum on mobile, portal, kiosk and agent PWA. 32 px minimum (24 px absolute floor per WCAG 2.2) on dense desktop tables, with spacing to keep the 24 px target circle clear.

---

## 5. Motion

Purposeful and fast. Motion explains where something came from or went; it never delays work.

### 5.1 Durations

| Token | Value | Use |
|---|---|---|
| `--duration-0` | 0 ms | Keyboard-triggered actions, command palette open and close, J/K row moves, anything used 100+ times a day |
| `--duration-micro` | 100 ms | Press feedback, checkbox, switch, colour and background changes |
| `--duration-fast` | 150 ms | Tooltip, hover card, dropdown and popover exit, toast exit, reduced-motion fades |
| `--duration-base` | 200 ms | Dropdown and popover enter, tab content, accordion, inline validation |
| `--duration-panel` | 180 ms | Detail panel slide-in (master prompt spec), ease-out |
| `--duration-moderate` | 250 ms | Dialog enter, sheet exit, in-app list view transitions |
| `--duration-slow` | 300 ms | Mobile bottom sheet enter, listing card to detail view transition, success check |
| `--duration-toast` | 400 ms | Toast enter only |
| `--duration-showcase` | 500 to 700 ms | Public site only: brand story reveals, first-visit hero. Never in the app |

Exits are one step faster than enters. Nothing on a core flow exceeds 300 ms.

### 5.2 Easings

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Default for enter and exit |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Elements moving or resizing on screen |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | View transitions, tab indicator |
| `--ease-emphasized-decelerate` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Large surfaces entering (sheets, hero) |
| `--ease-emphasized-accelerate` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | Large surfaces leaving |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Mobile bottom sheet and drawer |
| `--ease-hover` | `ease` | Hover and colour only |
| `--ease-linear` | `linear` | Progress, skeleton shimmer, loader arc |

Banned: `ease-in` on any UI element.

### 5.3 Springs (Motion, mass 1)

| Token | Config | Use |
|---|---|---|
| `spring.snappy` | `{ type: 'spring', stiffness: 1400, damping: 67 }` | Toggles, chip add and remove, small layout shifts |
| `spring.default` | `{ type: 'spring', stiffness: 700, damping: 48 }` | Kanban card settle, reorder, sheet snap points |
| `spring.gentle` | `{ type: 'spring', stiffness: 300, damping: 31 }` | Large panels, map bottom sheet |
| `spring.effects` | `{ type: 'spring', stiffness: 1600, damping: 80 }` | Opacity or scale tied to a gesture |
| `spring.drag` | `{ type: 'spring', bounce: 0.15, visualDuration: 0.3 }` + gesture velocity | Drag release, swipe gallery, drag to dismiss |

### 5.4 Transform rules

- Enter popovers from `opacity 0, scale 0.96` with Radix transform origin; toasts and sheets translate (toast `translateY(8px)`, sheet full width or height). Never `scale(0)`.
- Press: `scale(0.97)` at `--duration-micro` on buttons and cards.
- Stagger lists 40 ms per item, at most 8 items, the rest appear together.
- Animate only `transform`, `opacity`, `clip-path`, `filter: blur(<= 4px)`. Never width, height, top or left (use layout animations, which use transforms).
- Number count-ups on dashboard KPIs: 600 ms is too long for the app, so count-up runs 300 ms with `--ease-out` and only on first load of the dashboard, not on refresh.

### 5.5 Named motions

| Motion | Spec |
|---|---|
| Detail panel open | Slide from right 24 px + fade, 180 ms `--ease-out`; content already rendered from cache. Close 150 ms |
| List item enter, exit, reorder | Layout animation `spring.default`; exit fade 150 ms; new realtime rows get a 1.2 s brand-blue-50 background highlight that fades |
| Kanban drag | Lift: `scale 1.02`, `shadow-lg`, 100 ms. Follow pointer 1:1. Drop preview: dashed placeholder at target. Release: `spring.drag` with velocity, other cards shift with `spring.default` |
| "X moved Y" toast | Sonner toast with avatar, 400 ms enter, auto close 4 s, stacked at most 3 |
| Listing card to detail (public) | `<ViewTransition>` shared element on the cover photo and price, 300 ms `--ease-standard`; falls back to instant navigation where unsupported |
| Gallery swipe | Embla with `spring.drag`; pinch zoom in fullscreen |
| Success micro-interactions | Call logged, visit booked, deal won: spiral-to-check icon 300 ms plus a toast; deal won adds a subtle crimson confetti burst of 12 particles at most, 600 ms, app only, off under reduced motion |
| Skeleton shimmer | 1.5 s linear sweep, `neutral-100` to `neutral-50` |
| Hover (public cards) | `shadow-sm` to `shadow-md`, image `scale 1.03` inside clipped container, 200 ms |

### 5.6 Reduced motion

- `<MotionConfig reducedMotion="user">` at the app root; Tailwind `motion-safe:` and `motion-reduce:` variants.
- Under reduce: transforms, parallax, shimmer, confetti and view-transition morphs become 150 ms opacity fades or nothing. Count-ups show final values. Autoplay video shows its poster.
- Keyboard-triggered actions never animate in any mode.

### 5.7 Library rules

- Public site: CSS transitions, CSS scroll-driven animations and `<ViewTransition>` only. Zero Motion JS on first load (ESLint `no-restricted-imports` for `motion/react` under `src/app/(site)`).
- App: `m` + `LazyMotion` with `domAnimation` loaded async, `strict`; `domMax` only on routes with drag or layout animation (pipeline, unit grid, page builder, route planner).
- shadcn `data-[state=open]` animations are rewritten to use these tokens.

---

## 6. Interaction patterns

### 6.1 Optimistic mutation with undo (default for every write)

1. Update the UI in the same frame (TanStack Query `onMutate`: cancel queries, snapshot, `setQueryData`). Target under 50 ms to visible change; under 100 ms is the hard limit.
2. Client-generated UUID v7 and idempotency key for creates.
3. Server Action validates with the shared Zod schema and RBAC, writes, returns the row. Reconcile; invalidate only affected keys; call `updateTag()` when a public page depends on it.
4. On error: roll back, toast with the reason in plain words and a Retry action.
5. Destructive actions (delete, archive, unpublish, reassign in bulk) have no confirm dialog: apply, soft delete, toast "Lead deleted. Undo" for 6 s, pausable on hover or focus, `Cmd/Ctrl+Z` works. Confirm dialogs only for outside effects that cannot be recalled: sending a broadcast, publishing to portals, permanent media delete, sending documents for e-sign.
6. Realtime echoes are de-duplicated by `id` + `updated_at`.

### 6.2 Prefetch

- Sidebar, tabs and fixed nav use default `<Link>` prefetch.
- Table rows, cards and search results use `PrefetchLink`: prefetch on hover (60 ms debounce), focus and `touchstart`, and call `queryClient.prefetchQuery` for the detail panel data.
- In an open panel, prefetch next and previous records of the current list.
- Public listing grids prefetch only the shell on viewport and the full detail on intent.

### 6.3 Loading, skeletons and freshness

- Prefer cached or stale data to any loading state.
- No full-page spinners. A pending button keeps its width and shows an inline spinner.
- Skeleton appears only after 150 ms and stays at least 300 ms once shown. Skeletons match the final layout exactly (same heights, columns and row count as page size). Skeleton to content CLS is 0.
- Suspense boundaries wrap independent regions. Page title, filters and primary actions are never inside a slow boundary.
- Background refetch shows at most a 2 px top progress bar. Dashboards and reports show "Updated 2 min ago" with a refresh icon.

### 6.4 Detail panel

- Opens on row click or `Enter`, from the right, 560 px default, over the list (list remains interactive at `xl` and above, overlay below `lg`).
- URL state `?panel=lead:{id}` so it is shareable and survives refresh. `Esc` closes and returns focus to the row. `J` / `K` move to next and previous record while the panel is open.
- Header: title, key status chips, owner avatar, primary actions (Call, WhatsApp, Visit, more). Tabs below; the last-used tab is remembered per record type.
- Fields edit inline: click or `E`, `Enter` to commit, `Esc` to cancel, autosave with a quiet "Saved" tick. No separate edit mode.
- "Open full page" icon and `Shift+Enter` for deep work.

### 6.5 Command palette (`Cmd/Ctrl+K`)

- Opens instantly (no animation) from anywhere, including inside the panel.
- Sections: Recent, Actions ("New lead", "Log call", "Book visit", "Share listing", "New listing", "Start calling"), Records (leads, contacts, listings, buildings, deals, leases by name, phone, short code), Navigation, Settings, Ask AI ("Ask: 2BHK rentals in Lokhandwala under ₹90K").
- Context aware: with a record selected, actions apply to it ("Call Priya Test", "Change stage").
- Phone search matches any 4+ digit fragment; short codes match exactly (`PP-R-1042`, `L-10421`).
- Results under 200 ms from a local index of recent and assigned records plus a server search.

### 6.6 Keyboard shortcuts

| Scope | Keys | Action |
|---|---|---|
| Global | `Cmd/Ctrl+K` | Command palette |
| Global | `/` | Focus search in current list |
| Global | `?` | Shortcut sheet |
| Global | `G` then `D`, `I`, `L`, `P`, `C`, `V`, `S`, `O`, `T`, `R` | Go to My day, Inbox, Leads, Pipeline, Calling, Visits, Listings, Owners, Tasks, Reports |
| Global | `C` then `L` / `S` / `T` / `V` | Create lead, listing, task, visit |
| Global | `Cmd/Ctrl+B` | Toggle sidebar |
| Global | `Cmd/Ctrl+Z` | Undo last action |
| Global | `Alt+T` | Focus toasts |
| List | `J` / `K` | Next / previous row |
| List | `Enter` / `Shift+Enter` | Open panel / open full page |
| List | `Esc` | Close panel or clear selection |
| List | `X`, `Shift+X`, `Cmd/Ctrl+A` | Select, range select, select all |
| Record | `E` | Edit field inline |
| Record | `C` | Call |
| Record | `W` | WhatsApp |
| Record | `V` | Book visit (smart defaults, second click confirms) |
| Record | `T` / `N` | Add task / note |
| Record | `A` / `S` | Assign / change stage |
| Forms | `Cmd/Ctrl+Enter` | Save and close |
| Call screen | `C`, `H`, `1` to `9`, `N`, `S`, `P` | Call, hang up, outcome code, next, skip, pause |
| Views | `Shift+V` then `T` / `B` / `M` / `C` | Table, Board, Map, Calendar |

Single-letter shortcuts are disabled while focus is in an input. Shortcut hints appear in tooltips and menu items (`kbd` component). All shortcuts are listed on `/app/help/shortcuts` and remappable later.

### 6.7 Lists, filters, saved views, bulk actions

- Every list has: search, filter chips (add filter `F`, each chip editable in a popover, "Clear all"), sort, view switcher, column chooser, density (comfortable 48 px rows, compact 36 px), saved views (personal by default, "Share with team" to make shared, "Set as team default" for managers), export (permission-gated, audited), import.
- Filters live in the URL (shareable).
- Virtualise any list that can exceed 100 rows (TanStack Virtual). DOM row count stays under 150.
- Bulk action bar slides up from the bottom when 1 or more rows are selected: count, Assign, Stage, Tag, WhatsApp template, Add to queue, Export, Delete (undo toast). Selections across pages are explicit ("Select all 1,240 matching").

### 6.8 Forms

- React Hook Form + Zod (shared with server). Validate on blur, re-validate on change after first error. Error text below the field with an icon, `danger-text`, and focus moves to the first error on submit.
- Phone fields: country +91 default, format as you type (`98200 12345`), dedupe check as you type (after 10 digits) with "View existing lead".
- Money fields accept "1.25 cr", "85k", "1,25,00,000" and normalise; show the formatted value under the field.
- Smart defaults everywhere (visit: next free slot for the lead's owner, the lead's top match listing, type Site visit).
- Long forms are split into sections with a sticky summary on desktop; never a single 40-field column.

### 6.9 Empty, loading, error states

| State | Rule | Example copy |
|---|---|---|
| First-run empty | Spiral trace, one sentence of value, one primary action, one "Learn how" link | "No listings yet. Add your first property and it can go live on the website in two minutes." [Add listing] |
| Filtered empty | Say what filters hide results, offer "Clear filters" | "No leads match these filters. Clear filters" |
| Error (recoverable) | What happened, what to do, Retry | "We could not load visits. Check your connection and try again." [Retry] |
| Offline (PWA) | Banner, actions queue with a count | "You are offline. 2 changes will sync when you reconnect." |
| Permission | Explain who to ask | "Only managers can export leads. Ask Roshan for access." |
| 404 public | Search plus popular areas | "This page has moved or the property is no longer available. Here are similar homes in Lokhandwala." |

### 6.10 First-run checklist

Shown on My day for directors and managers until complete, dismissible: Upload your logo and office details; Invite your team; Set working hours; Connect WhatsApp (mock is fine); Add 5 listings; Publish the website; Set a routing rule; Import existing leads; Try the Playground. Progress ring, each item deep-links to the screen with a coach mark.

### 6.11 Notifications and toasts

- Toast types: success (auto close 4 s), info (4 s), action-required (persistent until acted), error (persistent with Retry). Bottom right desktop, top on mobile. At most 3 visible.
- Live team events ("Asha moved Rohan Test to Site visit") are toasts only when the user is on a related screen; otherwise they go to the notification centre.

---

## 7. Component inventory

Base: shadcn/ui on Radix, restyled with tokens: Button (primary, secondary, ghost, outline, destructive, link; sizes sm 32, md 40, lg 48; icon button), Input, Textarea, Select, Combobox, Checkbox, Radio, Switch, Slider (range), DatePicker, DateRangePicker, TimeSlots, Dialog, Sheet, Drawer (vaul), Popover, Tooltip, HoverCard, DropdownMenu, ContextMenu, Tabs, Accordion, Badge, Avatar, Card, Separator, Skeleton, Progress, Toast (Sonner), Command (cmdk), Table (TanStack), Calendar, Breadcrumb, Pagination, ScrollArea, Kbd, Toggle group, Form.

Every component documents: variants, sizes, states (default, hover, focus-visible, active, disabled, loading, error, selected, read-only), dark mode, RTL not required.

### Custom components

| Component | Variants | States and notes |
|---|---|---|
| `ListingCard` | `grid` (public), `list` (public horizontal), `compact` (admin, matches), `map-popup`, `share` (WhatsApp OG) | Cover image 4:3 with photo count, video and floor plan badges; PriceTag; BHK, AreaTag, locality line; landmark distance line; badges (New, Price reduced, Verified, Exclusive, Ready to move); save heart; Enquire and WhatsApp on hover (desktop) or always (mobile). States: loading skeleton, sold or let out (desaturated cover, status ribbon), hover, focus, saved |
| `PriceTag` | `sale`, `rent`, `lease`, `project-from`, `on-request` | Indian compact format (`₹1.25 Cr`, `₹85K/month`), qualifier chip (Negotiable, All inclusive, + taxes), deposit and maintenance line for rent, ₹/sq ft sub-line, EMI from link for sale, price-drop chip with old price struck. Crimson only for emphasis variant on featured |
| `AreaTag` | `carpet`, `built-up`, `super-built-up`, `plot` | Always labels basis ("850 sq ft carpet"); tooltip converts to sq m and other bases using listing's loading factor when known |
| `FactsGrid` | Residential, Commercial, Project unit | Mumbai material information block; hides empty fields; icons plus labels |
| `LeadCard` | `board`, `list`, `inbox-context`, `call-context` | Name (masked phone per role), requirement summary ("2 BHK rent, Lokhandwala, ₹80K to ₹1L"), source chip, temperature dot (Hot, Warm, Cold with text), score, owner avatar, SLA timer (time to first contact, turns warning then danger), Re-engaged chip, last activity relative time, presence avatars. States: dragging, selected, orphan (danger left border), updating (subtle pulse) |
| `RequirementCard` | `view`, `edit`, `compact` | Purpose, property type, BHK, carpet range, budget or rent + deposit, localities (chips), possession, furnishing, parking, purpose of buying, financing, pre-approved. Inline edit, AI-filled fields marked with a sparkle and "from call on 12 Dec" source note |
| `Timeline` | `full`, `compact` | Grouped by day, filter chips by type (Calls, WhatsApp, Email, Notes, Visits, Stage, Shares, Documents, Payments), sticky composer (note, task, log call). Item types: CallItem (player, duration, disposition, AI summary collapsed), MessageItem (channel icon, delivery ticks), StageChange, ShareItem (opened at, photos viewed), VisitItem, DocumentItem, PaymentItem, SystemItem. Virtualised |
| `CallScreen` | `preview`, `power`, `incoming` | Left: lead context and requirement; centre: script panel (versioned) and objection snippets; right: last interactions and quick fields. Top bar: call state (Ringing, Connected 02:14, On hold), mute, hold, hang up, queue progress "8 of 50". Keyboard first |
| `OutcomeForm` | `call`, `visit-feedback`, `walk-in` | Opens automatically on hang-up; disposition grid with number keys 1 to 9; next step; follow-up date with smart chips (Tomorrow 11 AM, In 3 days); notes with AI summary prefilled; required fields per disposition; `Cmd+Enter` saves and dials next |
| `Dialer` | Floating mini (anywhere), full (call screen) | Click-to-call state shared app-wide |
| `UnitGrid` | `tower` (floors x units), `table` | Cells coloured by status (Available, Hold, Booked, Sold, Blocked) with text labels and patterns for colour-blind safety; hold countdown ring; presence avatars ("3 viewing"); click opens unit panel with cost sheet |
| `KanbanBoard` | Leads pipeline, Deals, Leases renewal, Maintenance | Column header with count and value sum (₹), WIP hint, collapse; virtualised columns; dnd-kit with keyboard drag (`Space` to lift, arrows, `Space` to drop); drop previews; required-field prompt on drop; live presence and "X moved Y" |
| `MapSplit` | Public search, admin listings, visit route | MapLibre with OSM tiles; clustered brand-blue pins with price labels; hover card syncs with list hover; "Search this area" on pan; list and map scroll independently; mobile shows list default and a Map toggle button that opens full screen map with a bottom sheet |
| `FilterChips` | Public (pill row, sheet on mobile), Admin (chips + add filter) | Each chip shows field and value, edit popover, remove; "More filters" sheet; result count updates live in the Apply button ("Show 42 homes") |
| `StatTile` | `kpi`, `kpi-with-trend`, `progress-target`, `sparkline` | Label, value (tabular, Indian compact), delta with arrow and sign, freshness "Updated 1 min ago", drill-down link; loading skeleton matches |
| `RequirementMatchList` / `MatchCard` | Listing to leads, lead to listings | Strong / Good / Fair label with text, reasons list ("₹5L over budget", "2 km from Lokhandwala"), bulk share |
| `SearchBar` (public hero) | Tabs Buy, Rent, Commercial, New projects; locality autocomplete; BHK; budget | Mobile: full screen search sheet |
| `GalleryViewer` | Inline carousel, grid mosaic (desktop), fullscreen | Tabs Photos, Floor plan, Video, 360, Map; counts; "Actual photo" / "Artist's impression" labels; swipe and keyboard |
| `StickyContactBar` | Listing mobile, project mobile | WhatsApp (prefilled with code, logged), Call (logged), Schedule visit |
| `VisitSlotPicker` | Public (date chips + times), Admin (agent availability aware) | 2-click booking in admin |
| `AgentCard` | Public, admin mini | Photo, name, languages, response time, listings count, WhatsApp and call |
| `ReraBadge` | Agent, Project | MahaRERA number, "Verify on MahaRERA" link, QR (project), "Checked on {date}" |
| `TrustStrip` | Public | Since 2007 (per Pranjal), MahaRERA agent number, partner logos only with permission, real review rating |
| `Calculator` | EMI, stamp duty, rent vs buy, affordability, area converter, yield | Inputs left, results right with chart, share result |
| `DepositLedger` | Lease, deposits screen, portal | Running balance, entries with proof thumbnails, share proof |
| `LeaseTimeline` | Lease detail | Start, lock-in end, escalation dates, notice window, end, renewal reminders at 90/60/30 |
| `WorkflowCanvas` | Automations | Nodes (trigger, wait, condition, branch, action, AI step), minimap, test run overlay |
| `PageBuilder` blocks | Hero, listing grid by query, area cards, text, image, gallery, video, testimonial, FAQ, CTA, form, calculator, map, team, stats | Drag to reorder, inline edit, device preview |
| `PresenceAvatars` | Board column, record header, unit grid | Max 3 then +N |
| `SLATimer` | Lead card, inbox | Neutral then warning at 80 percent then danger after breach, with text |
| `EmptyState`, `ErrorState`, `OfflineBanner` | As in 6.9 | |
| `PerfPanel` (dev only) | Floating | Route timings, query timings, Web Vitals |

---

## 8. Indian formatting rules

All formatting goes through `src/lib/format.ts` (unit tested). Locale `en-IN`, timezone `Asia/Kolkata`.

| Kind | Rule | Examples |
|---|---|---|
| Full rupees | Indian grouping, ₹ prefix, no space, no decimals unless paise matter | ₹1,25,00,000; ₹85,000; ₹12,50,000.50 (receipts only) |
| Compact (cards, chips, charts) | Crore at 1 Cr and above with up to 2 decimals trimmed; lakh from 1 L to under 1 Cr; K from 1,000 to under 1 L | ₹1.25 Cr; ₹4 Cr; ₹85 L; ₹62.5 L; ₹85K; ₹1.1 L |
| Rent | Compact plus "/month" | ₹85K/month; ₹1.1 L/month |
| Ranges | "to" between values, shared unit once | ₹1.2 Cr to ₹4 Cr; ₹70K to ₹1.1 L/month |
| ₹ per sq ft | Full grouping, "/sq ft" | ₹41,400/sq ft |
| Areas | Integer sq ft with grouping, basis named | 1,050 sq ft carpet; 1,450 sq ft built-up |
| Area conversions | Shown on demand: 1 sq m = 10.7639 sq ft | 97.5 sq m |
| BHK | "2 BHK", "2.5 BHK", "1 RK", "Studio" | |
| Floors | "Floor 7 of 22", "Ground of 4", "Lower ground" | |
| Dates | `d MMM yyyy` | 11 Dec 2026 |
| Dates (relative, recent) | Under 1 min "Just now", then "5 min ago", "2 hr ago", "Yesterday, 4:30 PM", then absolute | |
| Times | 12-hour with AM/PM, IST implied; show "IST" only in emails and PDFs | 4:30 PM |
| Date ranges | "11 to 14 Dec 2026", "28 Dec 2026 to 3 Jan 2027" | |
| Phone | E.164 stored (`+919820012345`); displayed `+91 98200 12345`; landline `022 2673 4758`; masked for restricted roles `+91 98XXX XX345` | |
| Percentages | Up to 1 decimal | 10.5% |
| Counts | Indian grouping above 999 | 1,240 leads; 12,40,000 views |
| GST | Show base, CGST, SGST (or IGST) lines on invoices | |
| Units on inputs | Accept "1.25 cr", "1.25cr", "125 lakh", "85k", "1,25,00,000" | normalise to paise |

Money is stored as bigint paise; never use floating point for money.

---

## 9. Copy rules

- Indian English (colour, organisation, centre, licence as noun, enrol). Short, plain, warm. Second person ("your listing").
- **No em dashes or en dashes in any UI copy, emails, WhatsApp templates or PDFs.** Use a comma, colon, full stop or "to" for ranges. A lint rule (`scripts/check-copy.ts`) fails CI if U+2014 or U+2013 appear in `messages/*.json`, templates or seed copy.
- Sentence case for buttons, headings, tabs, menu items. Buttons start with a verb: "Book visit", "Share listing", "Log call", "Publish to website".
- Name things the way Pranjal's team does: lead, enquiry, site visit, token, agreement, leave and licence, deposit, brokerage, society, carpet area, OC, MahaRERA.
- Numbers in figures. Indian formats per Section 8.
- Claims about Pranjal are only those in master prompt Section 1, always attributable ("Since 2007", "MahaRERA agent: Roshan Gupta, A51800000756"). Never invent awards, counts or reviews. Seed and placeholder copy is visibly marked ("Sample listing", "Placeholder photo").
- Fair housing: public listing copy may not state religion, community, caste, diet, marital status or gender preferences. Allowed tenant attributes: Family, Company lease, Working professionals, Students, Any. The AI writer and the save action both run the fair-housing filter.
- Error messages say what happened and what to do, no blame, no codes in the main text.
- All strings live in `messages/{en,hi,mr}.json` via next-intl keys from day one.

Microcopy examples:

| Context | Copy |
|---|---|
| Duplicate while typing | "This number belongs to Rohan Test (L-10421), added 3 Dec by Asha. View existing lead" |
| Undo toast | "Lead moved to Lost. Undo" |
| Visit booked | "Visit booked for Sat 14 Dec, 11:00 AM. Confirmation sent on WhatsApp." |
| SLA warning | "Not contacted for 12 min. Call now" |
| Publish toggle | "Live on website" / "Hidden from website" |
| Listing readiness | "Add 3 more photos and a floor plan to make this listing website ready." |
| Deposit proof shared | "Refund proof shared with tenant and landlord on WhatsApp." |
| Public enquiry success | "Thanks, Priya. Meghna's team will call you within 30 minutes during office hours." (time promise only if configured) |
| Consent line | "By sending this, you agree that Pranjal Properties may contact you about properties by call, SMS or WhatsApp. You can opt out anytime." |

---

## 10. Accessibility

Target WCAG 2.2 AA on every screen; Lighthouse accessibility 95+ in CI (shell and public templates); axe checks in Playwright on every page visited by e2e tests.

- Contrast: text 4.5:1 (3:1 for 24 px or 18.66 px bold), UI components and graphics 3:1. Tokens verified in Section 2 and by the contrast unit test.
- Focus visible on every interactive element: 2 px solid `brand-blue` outline, 2 px offset (dark mode `#4A9BDB`), `:focus-visible` only, never removed. Focus not obscured by sticky bars (WCAG 2.4.11): sticky headers add `scroll-padding-top`.
- Target size: 24 x 24 px minimum everywhere (2.5.8), 44 x 44 px on mobile, portals, kiosk and agent PWA.
- Dragging alternatives (2.5.7): every drag (Kanban, reorder, route) has a menu or keyboard alternative ("Move to stage", arrow keys).
- Keyboard: everything operable; roving tabindex in grids and boards; dialogs trap and restore focus; skip link on public pages; no keyboard traps.
- Screen readers: landmark regions, one `h1` per page, labelled icon buttons, `aria-live="polite"` region for toasts and realtime updates (throttled), tables with proper headers, charts with text summaries and table fallback, prices read naturally ("1.25 crore rupees" via `aria-label`).
- Forms: visible labels (no placeholder-only), errors linked with `aria-describedby`, autocomplete attributes (`tel`, `name`, `email`), no redundant entry (3.3.7): remember previous answers within a flow; accessible authentication (3.3.8): OTP fields support paste and autofill, no cognitive puzzles.
- Motion: reduced-motion support per 5.6; no flashing.
- Status never by colour alone: text label plus icon or pattern.
- Language: `lang="en-IN"` and per-string `lang` for Hindi and Marathi content.
- Zoom to 200 percent and 320 px width without loss (reflow).

---

## 11. Performance budgets

Master prompt numbers win where stricter. Enforced in CI from M1.

| Budget | Target | Enforced by | Measured by |
|---|---|---|---|
| Public LCP, mobile 4G p75 | at or under 2.0 s | Lighthouse CI on 5 templates (home, landing, listing, area, blog), mobile throttling, 3 runs median | Vercel Speed Insights and `web-vitals` RUM |
| Public CLS | at or under 0.05 | Lighthouse CI; lint requiring width and height or `fill` on images | RUM |
| INP (all) | at or under 150 ms | Lighthouse CI TBT at or under 200 ms; Playwright trace check for long tasks over 50 ms on key flows | RUM with attribution |
| Public TTFB from Mumbai | at or under 400 ms p75 | `ensureStatic='navigation'` on public layouts | RUM, Vercel Observability |
| JS per public page | at or under 100 KB gzipped first load | size-limit (fails PR) | Bundle analyzer |
| JS per admin route | at or under 200 KB gzipped first load (shell at or under 180 KB, a route adds at most 60 KB but total capped at 200 KB) | size-limit groups per route | Bundle analyzer diff |
| Motion JS on public first load | 0 KB | ESLint import restriction, size-limit entry | Bundle analyzer |
| Fonts | at most 4 files, at most 90 KB | size-limit font entry | Lighthouse resource summary |
| LCP hero image | at or under 120 KB AVIF at 1080 w, one preload per page | Upload pipeline caps, Lighthouse budget | Speed Insights LCP element |
| Admin route transition | under 150 ms perceived | `instant()` Playwright tests on top 10 navigations | Dev perf panel, RUM marks |
| Detail panel open from cache | under 100 ms | Playwright timing assertion | RUM mark |
| Mutation feedback | under 100 ms visible (target 50 ms); server confirm p95 under 300 ms | Optimistic pattern in review checklist; Playwright timing | `performance.mark` RUM |
| Search results | under 200 ms | Playwright timing on palette and list search with seed data | RUM |
| 10,000 lead list scroll | 60 fps, DOM rows under 150 | Playwright check on 10,000-row fixture | React Profiler in dev |
| Postgres queries | none over 50 ms on seed data; PK p95 under 5 ms, list p95 under 25 ms, search p95 under 60 ms; at most 3 sequential round trips per request | Query timing test over seed, `EXPLAIN` review for new hot paths, Supabase advisors clean | `pg_stat_statements`, dev perf panel |
| Server p95 | under 300 ms on seed locally | Playwright plus server timing headers | Vercel Observability |
| Realtime end to end (lead in, card visible) | under 2 s, p95 event to UI under 500 ms | e2e test from Playground event to board card | Sampled client timestamp diff |
| Director dashboard | loads under 1 s on seed | Playwright timing | RUM |
| Lighthouse (lab, mobile) | Performance 95+ public, 90+ app login; Accessibility 95+ | LHCI assertions | LHCI history |

Any route whose field p75 leaves "good" is a P1 bug fixed before the next milestone.

---

## 12. Tailwind v4 tokens (paste into `src/styles/tokens.css`)

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

@theme {
  /* Fonts (variables set by next/font) */
  --font-display: var(--font-jakarta), ui-sans-serif, system-ui, sans-serif;
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, sans-serif;

  /* Brand blue */
  --color-brand-50: #EAF3FA;
  --color-brand-100: #D3E6F4;
  --color-brand-200: #A8CDE9;
  --color-brand-300: #6FAEDB;
  --color-brand-400: #2F7DC0;
  --color-brand-500: #0A6DB3;
  --color-brand-600: #015DA1;
  --color-brand-700: #014A80;
  --color-brand-800: #013A65;
  --color-brand-900: #022B4B;
  --color-brand-950: #011B30;

  /* Crimson accent */
  --color-crimson-50: #FBEAEE;
  --color-crimson-100: #F5CCD6;
  --color-crimson-500: #C4123F;
  --color-crimson-600: #A10129;
  --color-crimson-700: #820121;

  /* Neutrals */
  --color-neutral-0: #FFFFFF;
  --color-neutral-25: #FBFCFD;
  --color-neutral-50: #F7F8FA;
  --color-neutral-100: #EEF1F4;
  --color-neutral-200: #E6E9EE;
  --color-neutral-300: #C9CED6;
  --color-neutral-400: #8A94A3;
  --color-neutral-500: #5B6675;
  --color-neutral-600: #475263;
  --color-neutral-700: #333D4D;
  --color-neutral-800: #1F2937;
  --color-neutral-900: #0E1726;

  /* Semantic aliases */
  --color-ink: #0E1726;
  --color-slate: #5B6675;
  --color-line: #E6E9EE;
  --color-canvas: #FFFFFF;
  --color-canvas-alt: #F7F8FA;

  /* Status */
  --color-success: #1E9E6A;
  --color-success-text: #137A50;
  --color-warning: #D98B00;
  --color-warning-text: #8F5B00;
  --color-danger: #D93A3A;
  --color-danger-text: #C42F2F;
  --color-info: #2F80ED;
  --color-info-text: #1F6FD6;

  /* Chart (light) */
  --color-chart-1: #015DA1;
  --color-chart-2: #2BA3A8;
  --color-chart-3: #B06F00;
  --color-chart-4: #6E56CF;
  --color-chart-5: #A10129;
  --color-chart-6: #5B6675;
  --color-chart-7: #2A86C4;
  --color-chart-8: #1E9E6A;

  /* Type scale */
  --text-display-xl: 3.5rem;
  --text-display-xl--line-height: 1.05;
  --text-display: 2.75rem;
  --text-display--line-height: 1.1;
  --text-h1: 2rem;
  --text-h1--line-height: 1.2;
  --text-h2: 1.5rem;
  --text-h2--line-height: 1.25;
  --text-h3: 1.25rem;
  --text-h3--line-height: 1.3;
  --text-h4: 1.0625rem;
  --text-h4--line-height: 1.35;
  --text-body-lg: 1.125rem;
  --text-body-lg--line-height: 1.6;
  --text-body: 1rem;
  --text-body--line-height: 1.55;
  --text-ui: 0.875rem;
  --text-ui--line-height: 1.45;
  --text-ui-sm: 0.8125rem;
  --text-ui-sm--line-height: 1.4;
  --text-caption: 0.75rem;
  --text-caption--line-height: 1.35;

  /* Radii */
  --radius-xs: 4px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;

  /* Shadows */
  --shadow-xs: 0 1px 2px rgb(14 23 38 / 0.06);
  --shadow-sm: 0 1px 3px rgb(14 23 38 / 0.08), 0 1px 2px rgb(14 23 38 / 0.04);
  --shadow-md: 0 4px 12px rgb(14 23 38 / 0.08), 0 2px 4px rgb(14 23 38 / 0.04);
  --shadow-lg: 0 12px 32px rgb(14 23 38 / 0.12), 0 4px 8px rgb(14 23 38 / 0.04);
  --shadow-focus: 0 0 0 2px #FFFFFF, 0 0 0 4px #015DA1;

  /* Motion */
  --duration-0: 0ms;
  --duration-micro: 100ms;
  --duration-fast: 150ms;
  --duration-panel: 180ms;
  --duration-base: 200ms;
  --duration-moderate: 250ms;
  --duration-slow: 300ms;
  --duration-toast: 400ms;
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-emphasized-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1);
  --ease-emphasized-accelerate: cubic-bezier(0.3, 0, 0.8, 0.15);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);

  --animate-shimmer: shimmer 1.5s linear infinite;
  @keyframes shimmer {
    from { background-position: -200% 0; }
    to { background-position: 200% 0; }
  }
}

/* Semantic surface tokens that flip in dark mode (admin only) */
:root {
  --bg: var(--color-canvas-alt);
  --surface: var(--color-canvas);
  --surface-raised: var(--color-neutral-25);
  --border: var(--color-line);
  --fg: var(--color-ink);
  --fg-muted: var(--color-slate);
  --primary: var(--color-brand-600);
  --primary-hover: var(--color-brand-700);
  --primary-fg: #FFFFFF;
  --accent: var(--color-crimson-600);
  --ring: var(--color-brand-600);
}
.dark {
  --bg: #0B1A2E;
  --surface: #11233B;
  --surface-raised: #16304F;
  --border: #22406A;
  --fg: #E6EDF5;
  --fg-muted: #94A3B8;
  --primary: #4A9BDB;
  --primary-hover: #6CB4EA;
  --primary-fg: #0B1A2E;
  --accent: #E9707A;
  --ring: #4A9BDB;
  --color-success: #4CC08F;
  --color-warning: #F2B84B;
  --color-danger: #F07A7A;
  --color-info: #6CB4EA;
  --color-chart-1: #4A9BDB;
  --color-chart-3: #F2B84B;
  --color-chart-4: #9C8AE6;
  --color-chart-5: #E9707A;
  --color-chart-6: #94A3B8;
  --color-chart-7: #6CB4EA;
  --color-chart-8: #4CC08F;
}

@layer base {
  :focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .tnum { font-variant-numeric: tabular-nums; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: var(--duration-fast) !important;
      transition-property: opacity, color, background-color, border-color !important;
    }
  }
}
```

Motion springs live in `src/lib/motion.ts`:

```ts
export const spring = {
  snappy: { type: 'spring', stiffness: 1400, damping: 67 },
  default: { type: 'spring', stiffness: 700, damping: 48 },
  gentle: { type: 'spring', stiffness: 300, damping: 31 },
  effects: { type: 'spring', stiffness: 1600, damping: 80 },
  drag: { type: 'spring', bounce: 0.15, visualDuration: 0.3 },
} as const;

export const duration = { micro: 0.1, fast: 0.15, panel: 0.18, base: 0.2, moderate: 0.25, slow: 0.3 } as const;
export const ease = { out: [0.23, 1, 0.32, 1], inOut: [0.77, 0, 0.175, 1], standard: [0.2, 0, 0, 1] } as const;
```

---

## 13. Design review checklist (every screen, before "done")

1. Researched against the references named in `docs/research/` for that screen type; note which patterns were used.
2. Desktop and mobile layouts; empty, loading, error, offline and permission states built.
3. Core action reachable in 3 clicks or fewer (lead to scheduled visit in 2).
4. Keyboard path works end to end; shortcuts documented in the shortcut sheet.
5. Every write optimistic with undo or retry; no full-page spinner; skeleton matches layout.
6. Tokens only (no raw hex or ad hoc spacing); dark mode checked for admin screens.
7. Indian formatting through `format.ts`; no em or en dashes; strings in i18n files.
8. Axe clean; focus visible; targets sized; drag alternatives present.
9. Motion within tokens; reduced motion checked.
10. Budgets met (size-limit, Lighthouse where public, timing tests where listed).
