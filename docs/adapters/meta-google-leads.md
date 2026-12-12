# Meta Lead Ads, Google lead forms and click-to-WhatsApp

Setup steps for going live and which fields land where. Code: `src/integrations/ads/**`,
`src/modules/lead-sources/**`, routes in `src/app/api/webhooks/{meta,google-leads,ctwa}`.

Real network calls only happen with `LIVE_MODE=true` and the provider's env keys set (`isLive()` in
`src/integrations/ads/live.ts`). Otherwise everything runs on mocks: sample pages and forms, embedded sample leads,
and conversion calls that are logged, not sent.

## Meta Lead Ads

### Flow

1. Meta calls `GET /api/webhooks/meta?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...` once; we echo the
   challenge when the verify token matches (`META_VERIFY_TOKEN` in live mode, the card's verify token in mock mode).
2. For every new lead Meta POSTs a `leadgen` change signed with `X-Hub-Signature-256` (HMAC of the raw body with the
   app secret). We verify, store one `inbound_events` row per `leadgen_id` (idempotent) and answer 200 at once.
3. After the response we fetch the lead from the Graph API (`GET /{leadgen_id}`, page token), apply the form mapping
   and call `captureLead()`.

### Per form mapping (Settings > Integrations > Meta forms)

| Setting | Effect |
| --- | --- |
| On / off | Off: leads are logged as `ignored` and not imported |
| Campaign | `leads.campaign_id` (else a campaign channel whose external ref is the form id, else utm_campaign = campaign code) |
| Source | `lead_sources.key`, default `meta_lead_ads` |
| Sub-source | `leads.sub_source`, default the form name |
| Project | Saved with the mapping for reporting |
| Intent | Picks the pipeline (rent, buy, lease, invest) |
| Field mapping | Each form question to name, first or last name, phone, email, message, locality, budget, bhk, or Do not import |
| UTM source, medium, campaign | Override the defaults (`facebook` or `instagram`, `paid_social`, the Meta campaign name) |

Default field mapping: `full_name` to name, `phone_number` to phone, `email` to email, `city` to locality. Questions
with no mapping are appended to the enquiry message as `question: answer`. Ad name and ad set name are stored as
utm_content and utm_term.

"Pull historical leads" fetches the form's leads from the last 30 days (`GET /{form_id}/leads`), skips lead ids
already seen and writes a row to `sync_logs` (shown under the mapping).

### Going live

1. Create a Meta app (Business type) and add the Webhooks and Facebook Login for Business products.
2. Request `leads_retrieval`, `pages_manage_metadata`, `pages_show_list` and `pages_read_engagement` (App Review).
3. Generate a long-lived page access token for each page and a system user token.
4. Set env: `META_APP_SECRET`, `META_PAGE_TOKEN`, `META_USER_TOKEN`, `META_VERIFY_TOKEN`, and `LIVE_MODE=true`.
5. In the app's Webhooks settings subscribe the Page object, field `leadgen`, callback
   `https://<your domain>/api/webhooks/meta`, verify token = `META_VERIFY_TOKEN`.
6. Subscribe each page to the app (`POST /{page_id}/subscribed_apps?subscribed_fields=leadgen`).
7. Click Connect on the Meta Lead Ads card, map each form, then send a test lead with Meta's Lead Ads Testing Tool and
   check Webhook logs.

## Google lead forms

Google Ads lead form assets POST each lead to a webhook. Body fields used:

| Google field | CRM |
| --- | --- |
| `lead_id` | Idempotency key, `external_id` |
| `user_column_data` FULL_NAME (or FIRST_NAME + LAST_NAME) | Name |
| PHONE_NUMBER | Phone (required) |
| EMAIL | Email |
| CITY | Hint in the enquiry message |
| Any other column | Appended to the message as `column name: value` |
| `form_id` | Sub-source `Google form {id}`, and campaign channel lookup |
| `campaign_id`, `gcl_id` | utm_campaign and gclid (utm_source google, utm_medium cpc) |

Going live: in the lead form asset, Export leads > Webhook integration, URL
`https://<your domain>/api/webhooks/google-leads`, key = `GOOGLE_LEAD_FORM_KEY` (or the card's secret in mock mode).
Use Send test data; test leads arrive with `is_test` and are logged as event type `lead_test`. The key is checked in
constant time and never stored with the event.

## Click-to-WhatsApp ads

The first message after someone taps a Meta ad that opens WhatsApp carries a `referral` object. M7's WhatsApp
webhook should forward the raw Cloud API webhook to `POST /api/webhooks/ctwa` (same `X-Hub-Signature-256` signature)
or call `parseCtwaMessage()` plus the ingest pipeline directly. Only messages with an ad referral become leads:
source `click_to_whatsapp`, sub-source `Ad: {headline}`, utm_source facebook, utm_medium ctwa, `ctwa_clid` as fbclid.

## Conversions (CAPI and offline)

`buildMetaCapiPayload` / `sendMetaConversion` and `buildGoogleOfflinePayload` / `sendGoogleOfflineConversion` in
`src/integrations/ads/conversions.ts` hash phone and email with SHA-256 as both platforms require. They are mocks
unless live (`META_CAPI_TOKEN`, `META_PIXEL_ID`, Google Ads keys). Send only for contacts with the `ads_matching`
consent purpose.
