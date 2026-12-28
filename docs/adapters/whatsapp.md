# WhatsApp adapter and the unified inbox

Code: `src/integrations/whatsapp/` (adapter), `src/modules/messaging/` (conversations, messages, inbox),
webhook `GET|POST /api/webhooks/whatsapp`, queue `whatsapp.event`, page `/app/inbox`.

## Safety

- Development uses the **mock** adapter. Nothing reaches a real phone.
- Real messages leave only when `LIVE_MODE=true` **and** a number is connected in Settings, Integrations, WhatsApp
  (or through the `WHATSAPP_*` env keys). In live mode without a number, sending is an error, never a pretend send.
- The browser never receives a customer's number. Conversations carry a masked address (`+91 9XXXX XX234`);
  the server sends.
- Contacts marked "do not contact" can only get internal notes.
- The inbox simulator (flask icon) is refused when `LIVE_MODE=true` and hidden from own-scope roles.

## Connect a real number

You need a Meta app with the WhatsApp product, a number that is **not** in use in the WhatsApp or WhatsApp Business
app (using one number in both needs a Meta partner's signup flow, which we do not have), and a public https address.

1. Run the migration: `pnpm db:migrate`. A database built with `pnpm db:reset` has no migration journal, so there run
   `psql "$DATABASE_URL" -f src/db/migrations/0008_whatsapp.sql` instead (safe to repeat).
2. On the server set `DATA_ENCRYPTION_KEY` and keep the worker running (`pnpm worker`): files and the bot need it.
3. In Meta Business Settings, System users, create a system user, assign the app and the WhatsApp account to it, and
   generate a token that does not expire with `whatsapp_business_messaging` and `whatsapp_business_management`. The
   token on the API Setup page lasts 24 hours.
4. In the CRM open Settings, Integrations, WhatsApp. Fill in the phone number ID, the WhatsApp Business Account ID,
   the token and the app secret, plus a 6 digit PIN for a new number. We check all of it with Meta, register the
   number and subscribe to its messages. Nothing is saved unless every check passes.
5. In the Meta app, WhatsApp, Configuration, paste the callback URL and verify token from the same screen and
   subscribe to `messages` and `message_template_status_update`.
6. Set `LIVE_MODE=true`. This flag is shared: other integrations with keys go live too.
7. On the Templates page submit your templates to Meta, and check for updates later. Approvals also arrive by webhook.
8. Bot (optional): set `ANTHROPIC_API_KEY`, and `LLM_MODEL=claude-haiku-5-5` for the lowest cost, then switch it on.

Code: `src/modules/whatsapp/` (connection, files, new leads, bot), `src/integrations/meta/graph.ts` (Graph version,
errors), `src/integrations/whatsapp/meta-admin.ts` (account calls). Parts are adapted from wacrm (MIT, licence in
`docs/third-party/wacrm-LICENSE`).

## The bot

Off by default. It answers from published listings and the notes in Settings, says it is automated in its first
message, and hands over with a note to the team when the customer asks for a person, the answer is not in its facts,
it reaches its reply limit, or the AI fails. It stays out for 12 hours after a person replies, and for good in a chat
where it handed over or someone pressed Pause bot, until Resume bot. Links that are not our listings are never sent.

## Public API

Keys come from Settings, API keys. Scopes: `whatsapp:send`, `whatsapp:read`. The full contract is in
`/api/v1/openapi.json`.

| Call | Purpose |
| --- | --- |
| `POST /api/v1/whatsapp/messages` | Send `text`, `template` or `interactive` (buttons or list) to a contact's number |
| `GET /api/v1/whatsapp/messages/{id}` | Delivery status |
| `GET /api/v1/whatsapp/templates` | Approved templates and their variables |

The number must belong to a contact. The 24 hour window, opt-outs and marketing consent apply; a refusal is a 409.

## Interface (`types.ts`)

| Method | Purpose |
| --- | --- |
| `sendText({ orgId, messageId, to, body })` | Free text. Only inside the 24 hour window. |
| `sendTemplate({ ..., templateName, language, variables, headerMedia? })` | Approved template. Allowed any time. |
| `sendMedia({ ..., kind, url, file?, caption?, filename? })` | Image, document, video or audio, uploaded to Meta or by link. Window only. |
| `sendInteractive({ ..., body, buttons or list })` | Up to 3 reply buttons, or a menu of up to 10 rows. Window only. |
| `sendReaction({ ..., target, emoji })` | React to a customer's message; `null` takes it back. |
| `markRead(orgId, providerMessageId, typing?)` | Blue ticks, and "typing" while the bot thinks. |
| `parseWebhook({ headers, body, query })` | Verify and normalise callbacks into `WaEvent[]`. |

Normalised events: `message` (text, media, button, interactive, location; `referral` for click-to-WhatsApp ads)
and `status` (`sent`, `delivered`, `read`, `failed` with the provider's error).

24 hour window helpers (`window.ts`, client safe): `isWindowOpen`, `windowClosesAt`, `windowRemainingMs`,
`windowLabel`, `needsWindow(kind)`. The server enforces the rule in `sendOutbound`; the composer mirrors it.

## Mock

Every send returns a fake `wamid.mock.*` id and schedules jobs on `whatsapp.event`:

| Customer number ends in | What happens |
| --- | --- |
| 8 | `failed` after 1 s ("not on WhatsApp") |
| 0 | `delivered` after 1 s, never read |
| 9 | `delivered`, then `read` after 2 s |
| anything else | `delivered`, `read`, then a sample customer reply after 4 s |

`MOCK_WHATSAPP_TIME_SCALE` (default 1) scales the delays; `MOCK_WHATSAPP_AUTOREPLY=off` stops the replies.
`simulateInboundWhatsApp({ orgId, from, text })` fakes a customer message (inbox simulator, tests).

## One processor

`modules/messaging/processor.ts` handles every event, from the webhook route (right after the 200) and from the
worker (mock receipts, replies and webhook retries):

1. **Status**: finds the message by `(provider, providerMessageId)` and moves the tick forward only (failed wins).
   A receipt that beats its message row throws `MessageNotReadyError` and the worker retries it (up to 6 times).
2. **Message**: with a click-to-WhatsApp `referral` it first runs the lead pipeline (`recordEvent` with provider
   `ctwa`, then `processEvent`, which uses `parseCtwaMessage` and `captureLead`), then stores the message in the
   conversation for `(channel, number)`, linking contact, newest lead and assignee (lead owner, else contact owner,
   else unassigned). Repeat deliveries of the same id are ignored.
3. Publishes `inbox.message` / `inbox.status` on `org:{orgId}:inbox`, the lead timeline entry on `lead:{id}` and a
   toast for the assignee.

Outbound (`sendOutbound`): checks do-not-contact and the window, stores the message, sends through the active
adapter, sets `leads.first_contacted_at` on the first real reply (SLA), clears unread, assigns the sender when the
conversation had no owner, and writes a timeline entry (`whatsapp`, `sms`, `email` or `instagram`). Internal
notes never leave the building and stay off the timeline.

## Webhook

`POST /api/webhooks/whatsapp?k={endpoint key}` with Meta's body, signed `X-Hub-Signature-256` with the app secret
(the one saved in Settings first, then `META_APP_SECRET` when live or the per-org click-to-WhatsApp secret).
`?provider=gupshup|interakt|aisensy|wati|gallabox` uses that BSP's parser (they forward Meta's body, some wrapped
in `payload` or `data`). `GET` answers Meta's `hub.challenge` when `hub.verify_token` matches
the token shown in Settings (`WHATSAPP_VERIFY_TOKEN` when set) or the stored click-to-WhatsApp one. The older `/api/webhooks/ctwa` route still works for
lead-only forwarding.

## Providers (`providers/stub.ts`)

| Key | Env keys | Send endpoint | Status |
| --- | --- | --- | --- |
| `meta_cloud` | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET` | `POST https://graph.facebook.com/v25.0/{phone_number_id}/messages` | Implemented (Cloud API payloads in `cloud.ts`) |
| `gupshup` | `GUPSHUP_API_KEY`, `GUPSHUP_APP_NAME`, `GUPSHUP_SOURCE_NUMBER` | `POST https://api.gupshup.io/wa/api/v1/msg` | Stub |
| `interakt` | `INTERAKT_API_KEY` (+ `INTERAKT_WEBHOOK_SECRET`) | `POST https://api.interakt.ai/v1/public/message/` | Stub |
| `aisensy` | `AISENSY_API_KEY` | `POST https://backend.aisensy.com/campaign/t1/api/v2` | Stub |
| `wati` | `WATI_API_ENDPOINT`, `WATI_ACCESS_TOKEN` | `POST {endpoint}/api/v1/sendSessionMessage/{number}` | Stub |
| `gallabox` | `GALLABOX_API_KEY`, `GALLABOX_API_SECRET`, `GALLABOX_CHANNEL_ID` | `POST https://server.gallabox.com/devapi/messages/whatsapp` | Stub |

Pick one with `WHATSAPP_PROVIDER`. Stubs refuse to send until finished; verify each BSP's current API docs before
wiring it, since these endpoints change.

## Inbox

- Channels: WhatsApp, Instagram DM (mock, keyword auto replies in `instagram.ts`), website chat (mock), email, SMS.
- Views: Mine, Unassigned, All, Closed; channel chips; Unread; search by name, message or lead code.
- Visibility: inbox scope `all` sees everything. Narrower scopes see conversations assigned within their scope,
  unassigned ones and conversations on leads they can see. Own-scope users can only assign to themselves.
- Composer: Enter sends, Shift+Enter new line, `/` canned replies, Note (internal), Attach (private bucket, signed
  link), Template (approved templates with variables filled), AI draft (rule-based stub until the AI adapter).
- WhatsApp only: quote a message, react, Buttons (choices), Pause or Resume bot. `STOP` opts a customer out.
- Keys: J/K move, R reply, A assign, E close or reopen.
- `<WhatsAppComposer leadId />` opens the same thread in a dialog from the lead record (W, WhatsApp button) and
  the leads list (W).
