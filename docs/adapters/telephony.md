# Telephony adapter

Code: `src/integrations/telephony/` (adapter), `src/modules/calls/` (calls, recordings, dispositions),
`src/modules/call-queues/` (calling lists), webhook `POST /api/webhooks/telephony/{provider}`.

## Safety

- Development uses the **mock** adapter. It never dials anyone.
- A real adapter only places calls when `LIVE_MODE=true` **and** all its env keys are set. Otherwise it throws
  `TelephonyNotConfiguredError` and `activeTelephony()` falls back to the mock.
- The browser never receives a customer's number. `startCall` returns a masked number (`+91 9XXXX XX234`);
  the server dials. Callers have masked phone fields everywhere.

## Interface (`types.ts`)

| Method | Purpose |
| --- | --- |
| `clickToCall(req)` | Ring the agent, then the customer (`ClickToCallRequest`: orgId, callId, agentNumber, customerNumber, callerId, record). |
| `bridge(req)` | Insta call: bridge agent and a brand new lead. |
| `hangup(providerCallId)` | End a live call. |
| `allocateNumber` / `releaseNumber` | Tracking numbers for campaigns. |
| `parseWebhook({ headers, body, query })` | Verify and normalise provider callbacks into `TelephonyEvent[]`. |
| `fetchRecording(url)` | Download a recording (stored in the `recordings` bucket). |

Normalised events: `call.ringing`, `call.answered`, `call.ended` (with `endReason`), `call.missed`, `recording.ready`.
All events go through one processor (`modules/calls/processor.ts`, queue `telephony.event`), which:

1. finds the call by `(provider, providerCallId)`, or creates an inbound call (org from the tracking number, else
   `SITE_ORG_SLUG`; lead found by phone or captured as a new `phone` lead);
2. applies the status transition (`service.ts`, late or duplicate events are ignored);
3. sets `leads.first_contacted_at` on the first answered call (stops the SLA clock);
4. writes one timeline activity per call (`ref_table = calls`) when it ends;
5. creates a callback task on a missed inbound call (`createMissedCallCallbackTask`);
6. stores the recording and sets `meta.recordingUrl = /api/calls/{id}/recording` (session checked, scope checked);
7. publishes `call.updated` on `user:{agentId}` and `lead:{leadId}`.

## Mock behaviour

- Outcome by the customer number's last digit: `0` no answer, `9` busy, `8` failed, anything else answered.
- Timing is compressed by `MOCK_TELEPHONY_TIME_SCALE` (default `0.04`: a 2 minute call ends in about 5 s).
- Recordings are `mock://recording/...` tones, generated when played, so seeded calls need no files.
- Mock webhooks: `POST /api/webhooks/telephony/mock` with header `x-telephony-secret` equal to
  `TELEPHONY_WEBHOOK_SECRET` (or `AUTH_SECRET`), body `{ "events": [TelephonyEvent] }`.

## Providers (stubs)

| Key | Env keys | Webhook auth |
| --- | --- | --- |
| `acefone` | `ACEFONE_API_TOKEN` | `x-acefone-secret` = `ACEFONE_WEBHOOK_SECRET` |
| `exotel` | `EXOTEL_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN` | Basic auth on the callback URL |
| `myoperator` | `MYOPERATOR_API_KEY`, `MYOPERATOR_COMPANY_ID` | IP allow list |
| `tata_smartflo` | `SMARTFLO_API_TOKEN` | `x-smartflo-secret` |
| `knowlarity` | `KNOWLARITY_API_KEY`, `KNOWLARITY_SR_NUMBER` | IP allow list |
| `mcube` | `MCUBE_API_KEY` | IP allow list |
| `twilio` | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | `X-Twilio-Signature` (to add) |
| `sip` | `SIP_GATEWAY_URL`, `SIP_API_TOKEN` | `x-sip-secret` |

Field and status maps per provider are in `providers/stub.ts`. To go live with one vendor: implement
`clickToCall`, `hangup` and `allocateNumber` HTTP calls in a provider file, keep `parseWebhook` mapping, set the
env keys, `TELEPHONY_PROVIDER=<key>` and `LIVE_MODE=true`. Paid service: ask Akhilesh before enabling.

## Compliance (TRAI)

- Calling lists are either **enquired** (people who asked us) or **cold** (promotional).
- Cold lists cannot go live without `uses_140_series` and a valid `140XXXXXXX` caller ID, and are scrubbed
  against the DND registry (mock: numbers ending 13 or 31) plus the org suppression list before dialling.
- Opt-outs (`Do not call` outcome) are added to `suppression_list` and block every later call.
- Calling hours default to 09:00 to 21:00 IST.

## Actions for the dialer

`modules/calls/actions.ts`: `startCall`, `hangupCall`, `setDisposition`, `logExternalCall`, `getCallState`,
`listDispositions`. `modules/call-queues/actions.ts`: `claimNext`, `releaseQueueItem`, `createQueue`,
`activateQueue`, `pauseQueue`, `runDndScrub`. Realtime contract: `modules/calls/events.ts`.

## Insta call

Off by default. `organisations.settings.telephony.instaCall = true` makes every new lead (not inbound calls)
queue `call.insta`, which bridges the owner and the lead through the adapter (mock unless live).
