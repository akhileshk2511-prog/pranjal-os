# Security review (M16, December 2026)

Scope: the whole app as of M16, reviewed against the OWASP Top 10 (2021). Fixed items are in the code; open items
are listed at the end with a suggested owner and size.

## Controls in place

| Area | Control | Where |
| --- | --- | --- |
| Tenant isolation (A01) | Postgres RLS on every table with `organisation_id`, policy `organisation_id = app_org_id()` for reads and writes. Runtime role `app_user` is NOSUPERUSER NOBYPASSRLS. `pnpm check:rls` and `tests/unit/rls-audit.test.ts` fail the build if a table is missing it. | `src/db/migrations/0004_rls.sql`, `src/lib/security/rls-audit.ts` |
| Access control (A01) | Role matrix with data scope (own, team, branch, all) checked in every action and query; field masking for phones and emails. | `src/lib/rbac`, `src/lib/action.ts` |
| Portal isolation (A01) | Portal sessions are separate cookies; every portal query also filters by the signed-in contact or partner. | `src/modules/portal/auth` |
| Secrets at rest (A02) | Webhook secrets and verify tokens in `integration_accounts.config` are sealed with AES-256-GCM, bound to the field name. Key from `DATA_ENCRYPTION_KEY`; production refuses to start without it. Older plain values are still read and get sealed on the next write. | `src/lib/security/crypto.ts`, `src/modules/lead-sources/accounts.ts` |
| Passwords and keys (A02) | bcrypt for passwords; API and kiosk keys stored as hashes and compared in constant time; session tokens stored as hashes. | `src/integrations/auth/local.ts`, `src/modules/api-keys` |
| Injection (A03) | Drizzle query builder and tagged `sql` templates only; the custom report builder and NL search map to fixed column lists, user input is only ever a bound value. | `src/modules/reports`, `src/modules/ai/nl-search` |
| Cross-site scripting (A03) | React escaping; CMS and blog rich text is rendered from a structured document, not raw HTML. CSP blocks plugins, base tag hijacks and framing by other sites. | `src/lib/security/headers.ts` |
| Cross-site request forgery | Server actions are origin-checked by Next. Session cookies are `HttpOnly`, `Secure` in production and `SameSite=Lax` (kiosk: `Strict`). Cookie-authenticated route handlers that change data (uploads, presence) also refuse cross-site `Origin` and `Sec-Fetch-Site`. | `src/lib/security/request-guard.ts` |
| Rate limits (A04, A07) | Postgres-backed sliding window shared by all instances: login and OTP, public enquiry and owner forms, kiosk, tracking links, NPS, REST API per key. Falls back to memory if the database is unreachable. Expired windows are purged every minute. | `src/lib/security/rate-limit-store.ts`, migration `0007_m16d_security.sql` |
| Authentication (A07) | Same response and the same bcrypt time for unknown emails and wrong passwords; OTP attempt limits; sessions can be revoked remotely; expired sessions and codes are deleted by the nightly job. | `src/integrations/auth/local.ts`, `src/modules/privacy/jobs.ts` |
| Upload limits (A04) | Per-file limits (photos 20 to 25 MB) plus a request size cap checked from `Content-Length` before the body is read (listing photos 60 MB, library 200 MB, inspection photos 30 MB). Image types are sniffed, not trusted from the name. | upload routes under `src/app/api` |
| Security headers (A05) | CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS in production; `X-Powered-By` removed. | `next.config.ts` |
| Logging (A09) | Append-only audit log (a trigger blocks edits and deletes) for every change, export, permission change and sign-in. | `src/lib/audit`, `audit_logs` |
| Outbound calls (A10) | Adapters call fixed provider hosts only; webhook steps in automations are mocks unless `LIVE_MODE=true`. | `src/integrations` |
| Live mode | No adapter contacts a real service unless `LIVE_MODE=true` and its key is set. | every adapter `index.ts` |

## Content Security Policy notes

The CSP is static so public pages stay prerendered and cached. Next's streaming bootstrap needs inline scripts, so
`script-src` allows `'unsafe-inline'` (no `'unsafe-eval'` in production). Moving to per-request nonces would make
every page dynamic and slower; revisit if a third-party script is ever added. To trial a change, set
`CSP_REPORT_ONLY=true`. Map tiles come from `NEXT_PUBLIC_MAP_TILE_URL`; public OpenStreetMap tiles must not be
used in production (use a paid or self-hosted tile service).

## Open items

| Item | Risk | Suggested fix | Size |
| --- | --- | --- | --- |
| Existing plain secrets in `integration_accounts` | Low (development data only so far) | They are sealed on the next rotate or save; run a one-off reseal before go-live. | Small |
| Telephony and WhatsApp live secrets live in env vars | Low | Keep in the hosting provider's encrypted env; rotate on staff changes. | Process |
| WhatsApp sends happen inside the database transaction | Medium (slow provider holds a connection) | Move live sends to an after-commit job, as email already does. | Medium |
| `'unsafe-inline'` scripts | Medium | Nonce-based CSP once Next supports it with cached components. | Medium |
| No malware scan on uploads | Low to medium | Add a scanning step in the media job before files are shared outside the team. | Medium |
| Production file storage | High for go-live | Supabase and S3 storage adapters are stubs; finish one before launch (local disk is not persistent on Vercel). | Medium |
| Admin MFA | Medium | Require phone OTP as a second factor for directors and accounts. | Medium |
| Dependency audit | Ongoing | Run `pnpm audit` in CI and review monthly. | Process |

## Privacy (DPDP Act)

See `/app/settings/privacy`: requests are logged with a due date (`PRIVACY_REQUEST_DAYS`), exports download as JSON
and are audited, erasure needs a second approver and anonymises the contact while keeping financial records,
consent is append-only, and a nightly job counts (or, with `RETENTION_AUTO_ERASE=true`, anonymises) contacts past
`RETENTION_MONTHS`. The public grievance page is `/legal/grievance`; the officer's name and contact are placeholders
until Pranjal Properties confirms them.
