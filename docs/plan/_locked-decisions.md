# Locked decisions for Phase 1 (shared by all plan docs)

These are fixed so every plan doc agrees. decisions.md records each as an ADR.

1. Single Next.js 16.x app (App Router, React 19.x, TypeScript strict, `cacheComponents` on), pnpm. Route groups: `(site)` public website, `(app)` admin CRM/PMS/CMS under `/app`, `(portal)` owner/tenant/partner under `/portal`, `(kiosk)` walk-in desk under `/kiosk`. API route handlers under `/api` (webhooks, public REST v1, MCP).
2. Source layout: `src/app` (routes), `src/modules/<module>` (domain logic: actions, queries, zod schemas, components per module), `src/db` (Drizzle schema, migrations, seed), `src/integrations/<domain>` (interface + mock + real adapters), `src/components/ui` (shadcn), `src/lib` (auth, rbac, audit, money, format, i18n, realtime, jobs), `tests/` (vitest unit, playwright e2e).
3. Database: Postgres 16 with PostGIS + pg_trgm + unaccent. Primary: Supabase local (CLI + Docker) giving Postgres, Auth, Storage, Realtime. Fallback when Docker is unavailable: plain local Postgres plus built-in fallbacks (local auth via Auth.js-free cookie sessions in `src/lib/auth`, local disk storage adapter, SSE realtime adapter). Both paths behind adapters so app code does not change.
4. ORM: Drizzle ORM + drizzle-kit migrations. RLS policies written as SQL migrations. Server code runs queries inside a transaction that sets `app.org_id` and `app.user_id` (set_config) so RLS applies; app-level RBAC checks happen first in every server action.
5. IDs: UUID v7 primary keys. Human short codes for listings (`PP-R-1042` style: PP + type letter + number) and leads (`L-10421`).
6. Money as bigint paise (`_paise` suffix). Areas as numeric sq ft. Timestamps timestamptz, IST display. Every tenant table: `organisation_id`, `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at` (soft delete).
7. Background jobs: pg-boss (runs on Postgres, no extra service), worker started by `pnpm dev` via concurrently.
8. Realtime: Supabase Realtime Broadcast from Database on private per-org channels (not Postgres Changes); presence via Realtime Presence. Fallback adapter: SSE + Postgres LISTEN/NOTIFY.
9. Client data: TanStack Query with optimistic mutations, IndexedDB persistence for admin; server components for first paint.
10. Search: Postgres FTS (tsvector, generated columns) + trigram for fuzzy name/phone; Meilisearch adapter optional later.
11. UI: Tailwind v4, shadcn/ui, Radix, TanStack Table + Virtual, dnd-kit, MapLibre GL + OSM tiles, TipTap, Recharts, cmdk, Motion (framer-motion successor) loaded only in admin, Sonner, Embla, React Hook Form + Zod.
12. Fonts: headings Plus Jakarta Sans (600 to 800), body Inter, tabular numerals for prices. (The Poppins/Courier Prime in the pitch-deck prompt are for The Plugin's slides, not this product.)
13. Brand colours from master prompt Section 5. Admin has light + dark; public site light only.
14. i18n: next-intl, en default, hi and mr keys from day one.
15. Jobs, AI, PDFs (React-PDF), imports run in background with progress toasts.
16. Auth: Supabase Auth (email+password, magic link, phone OTP mock, Google). Demo users per role seeded.
17. Hosting target (later): Vercel bom1 + Supabase ap-south-1 Mumbai. Node runtime for DB routes (no Edge).
18. All external services via adapters with mocks default; real adapters need env keys AND `LIVE_MODE=true`.
19. Tenancy: shared schema multi-tenant (organisation_id + RLS), per-tenant branding and domain mapping table.
20. Public listing URL: `/property/[type]/[locality]/[slug]-[shortcode]`; search landing pages `/rent/[locality]/[bhk-type]` etc. per sitemap.md.
