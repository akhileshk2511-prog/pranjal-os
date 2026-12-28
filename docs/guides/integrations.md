# Integration guide

Every outside service is behind an adapter in `src/integrations/<name>`. Each has a mock that is used unless
`LIVE_MODE=true` **and** that adapter's keys are set, so development never contacts a real person or service.
Turn adapters on one at a time, test with your own number or email, then move on.

| Adapter | What it does | Env to go live | Notes |
| --- | --- | --- | --- |
| `whatsapp` | WhatsApp Cloud API: sends, templates, inbound webhook | None: connect in Settings, Integrations, WhatsApp. Or `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_VERIFY_TOKEN`, `META_APP_SECRET` | Templates need Meta approval. See `docs/adapters/whatsapp.md` |
| `sms` | MSG91 SMS with DLT | `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY`, `DLT_ENTITY_ID` | Every template needs a DLT template id; promotional SMS respect DND |
| `email` | Resend or SES | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | Dev mail lands in `/app/dev/mailbox` |
| `telephony` | Click-to-call, masked numbers, recordings | `TELEPHONY_PROVIDER`, `TELEPHONY_WEBHOOK_SECRET` | See `docs/adapters/telephony.md`; promotional calls need a 140-series number |
| `ads` | Meta and Google lead forms, CTWA | `META_PAGE_TOKEN`, `META_USER_TOKEN`, `GOOGLE_ADS_*` | See `docs/adapters/meta-google-leads.md` |
| `meta-capi`, `google-ads` | Offline conversions and audiences | `META_PIXEL_ID`, `META_CAPI_TOKEN`, `META_ADS_TOKEN`, `META_AD_ACCOUNT_ID`, `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_ACCESS_TOKEN` | Only people with an ads opt-in are sent, hashed |
| `portals` | 99acres, MagicBricks, Housing inbound leads | per-portal webhook secret in Integrations | See `docs/adapters/portals.md` |
| `inbound-email` | Parses portal lead emails | forwarding address from Integrations | |
| `esign` | Booking form e-sign (Leegality) | `ESIGN_PROVIDER`, `LEEGALITY_API_KEY` | |
| `calendar` | Google Calendar for visits | `CALENDAR_PROVIDER` | |
| `storage` | Photos, documents, PDFs | `STORAGE_ADAPTER`, `STORAGE_DIR` | Only `local` is implemented; Supabase and S3 are stubs to finish before go-live. Private files are served only through the app after a permission check |
| `realtime` | Live updates | `REALTIME_ADAPTER=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Default is Postgres LISTEN/NOTIFY over SSE |
| `llm` | Claude for summaries, drafts, NL search | `ANTHROPIC_API_KEY`, `LLM_MODEL`, `AI_HOURLY_LIMIT` | Prompts leave India; see the go-live notes |
| `stt` | Call transcripts | `STT_PROVIDER` | |
| `ai-captions` | Alt text for library images | `AI_CAPTIONS_PROVIDER`, `AI_CAPTIONS_API_KEY` | |
| MCP server | AI assistants read and act on the CRM | an API key with the right scopes | See `docs/adapters/mcp.md` |

## Webhook secrets

Secrets that the app generates for inbound webhooks (portals, Meta verify tokens) are stored encrypted with
`DATA_ENCRYPTION_KEY` and shown only to people with integration access. Rotate them from
`/app/settings/integrations`; the old secret stops working immediately.

## REST API

`GET /api/v1/openapi.json` describes the API (leads, lead by code, listings, form posts). Create keys with scopes in
`/app/settings/api-keys`. Each key is limited to a fixed number of requests per minute and every call is audited.
Try calls safely in `/app/dev/playground`.
