# WhatsApp adapter and the unified inbox

Code: `src/integrations/whatsapp/` (adapter), `src/modules/messaging/` (conversations, messages, inbox),
webhook `GET|POST /api/webhooks/whatsapp`, queue `whatsapp.event`, page `/app/inbox`.

## Safety

- Development uses the **mock** adapter. Nothing reaches a real phone.
- A real adapter sends only when `LIVE_MODE=true` **and** all its env keys are set. Otherwise it throws
  `WhatsAppNotConfiguredError` and `activeWhatsApp()` falls back to the mock.
- The browser never receives a customer's number. Conversations carry a masked address (`+91 9XXXX XX234`);
  the server sends.
- Contacts marked "do not contact" can only get internal notes.
- The inbox simulator (flask icon) is refused when `LIVE_MODE=true` and hidden from own-scope roles.

## Interface (`types.ts`)

| Method | Purpose |
| --- | --- |
| `sendText({ orgId, messageId, to, body })` | Free text. Only inside the 24 hour window. |
| `sendTemplate({ ..., templateName, language, variables, headerMedia? })` | Approved template. Allowed any time. |
| `sendMedia({ ..., kind, url, caption?, filename? })` | Image, document, video or audio by link. Window only. |
| `sendInteractive({ ..., body, buttons })` | Up to 3 reply buttons. Window only. |
| `markRead(orgId, providerMessageId)` | Blue ticks for the customer's message. |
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
(`META_APP_SECRET` when live, otherwise the per-org secret on the click-to-WhatsApp integration account).
`?provider=gupshup|interakt|aisensy|wati|gallabox` uses that BSP's parser (they forward Meta's body, some wrapped
in `payload` or `data`). `GET` answers Meta's `hub.challenge` when `hub.verify_token` matches
`WHATSAPP_VERIFY_TOKEN` (or the stored verify token). The older `/api/webhooks/ctwa` route still works for
lead-only forwarding.

## Providers (`providers/stub.ts`)

| Key | Env keys | Send endpoint | Status |
| --- | --- | --- | --- |
| `meta_cloud` | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET` | `POST https://graph.facebook.com/v21.0/{phone_number_id}/messages` | Implemented (Cloud API payloads in `cloud.ts`) |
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
- Keys: J/K move, R reply, A assign, E close or reopen.
- `<WhatsAppComposer leadId />` opens the same thread in a dialog from the lead record (W, WhatsApp button) and
  the leads list (W).
