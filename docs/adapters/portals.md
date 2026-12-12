# Property portals and inbound lead email

How leads from 99acres, MagicBricks, Housing.com, NoBroker, Square Yards, Makaan, CommonFloor, Sulekha and Quikr
reach the CRM, and what to do to go live. Code: `src/integrations/portals/**`, `src/integrations/inbound-email/**`,
`src/modules/lead-sources/**`, routes in `src/app/api/webhooks/**`.

## How a portal lead flows

1. The portal POSTs JSON (or form-encoded) to `POST /api/webhooks/portals/{portal}`.
   Portal keys: `99acres`, `magicbricks`, `housing`, `nobroker`, `squareyards`, `makaan`, `commonfloor`, `sulekha`, `quikr`.
2. The route verifies the push (shared token or HMAC, see the table), then stores the raw event in `inbound_events`
   with idempotency key `id:{portal lead id}`. A repeat delivery of the same id is logged as `duplicate` and never
   creates a second lead. When a payload has no id, the key is a SHA-256 of the raw body.
3. The route answers `200 { ok, eventId, duplicate }` straight away. The lead is created right after the response
   (Next `after()`), typically in 20 to 60 ms. A `lead.ingest` job 15 s later is the safety net; an atomic claim on
   the event means both paths together still create one lead.
4. `captureLead()` dedupes the contact by phone, re-engages an open lead if there is one, records consent
   (`portal:{portal}`), applies routing rules and publishes realtime events, so the lead appears on the pipeline
   board and in Leads within about a second.

## Verification per portal

| Portal | Mode | Where the secret goes |
| --- | --- | --- |
| 99acres, MagicBricks, NoBroker, Square Yards, Makaan, CommonFloor, Sulekha, Quikr | Shared token | `x-api-key` header, or `?token=` when the portal cannot set headers |
| Housing.com | HMAC SHA-256 of the raw body, hex | `x-housing-signature` header (`sha256=` prefix optional) |

Header names and verify modes live in `src/integrations/portals/specs.ts` (`PORTAL_SPECS`). The secret is the one
shown on the portal's card in Settings > Integrations (copy, or Rotate secret).

## Field mapping

`PORTAL_SPECS[portal].paths` lists the payload paths per CRM field. The first non-empty path wins, so small shape
differences between portal versions are tolerated.

| CRM field | Used for |
| --- | --- |
| id | Idempotency key and `leads.external_id` |
| name, phone, email | Contact (phone is required; it is normalised to +91 and deduped) |
| message | Enquiry message |
| intent | Mapped through `intentMap` to buy, rent, lease or invest; picks the pipeline |
| listingRef | If it equals a listing code (for example `PP-R-1042`), the lead is linked to that listing |
| project, locality, bhk, budget, city | Appended to the enquiry message as hints for the agent |

Source key per portal is `PORTAL_SPECS[portal].sourceKey` (Square Yards is `square_yards`, matching the seeded
`lead_sources`). The payload shapes are our best reading of each portal's partner material and must be checked against
a real sample from the live account before go-live: paste a real payload into a unit test next to the fixture in
`tests/unit/lead-sources.test.ts` and adjust the paths if a field is missed.

## Inbound lead email

Portals that only send email: give them a campaign tracking address (Campaigns > tracking emails). The mail
provider's inbound parse webhook posts `{ to, from, subject, text, messageId }` to `POST /api/webhooks/inbound-email`
with header `x-api-key` set to the Inbound lead email secret.

- The `to` address resolves the organisation and campaign (`resolveCampaignByTrackingEmail`).
- The sender or subject picks the portal template (`EMAIL_TEMPLATES`); plus-addressing (`leads+99acres@...`) also works.
- Source: the detected portal's source key, else the tracking email's source, else `email`. Sub-source: `Email to {address}`.
- Idempotency: `Message-ID`, else a hash of from, subject and body.

## Outbound: copy for portal and feeds

`copyForPortal(portal, listing)` returns paste-ready text for a portal's post-a-property form.
`feedRow(portal, listing)` returns a structured row for portals that accept bulk feeds (`syndication: 'feed'`).

## Going live (checklist)

1. Ask the portal's partner or account manager for lead push (webhook) access and send them the URL from the card,
   for example `https://<your domain>/api/webhooks/portals/99acres`. For more than one organisation, create an inbound
   endpoint and append `?k=<endpoint slug>`.
2. Set `LIVE_MODE=true` in the production environment and click Connect on the card. Webhooks answer 403 for a
   disconnected provider; in live mode no account is created automatically.
3. Give the portal the secret (or the HMAC key for Housing.com). Rotate it from the card if it leaks.
4. Ask for one test lead, check it in Settings > Integrations > Webhook logs, and fix any field path in `specs.ts`.
5. Failed events (for example an unexpected shape) can be replayed from the logs after a fix.

Secrets currently sit in `integration_accounts.config`. Before go-live with real portals, move them to
`credentials_encrypted` with a KMS-backed key (open item for the security milestone).
