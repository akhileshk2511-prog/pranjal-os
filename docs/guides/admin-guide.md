# Admin guide

For directors and whoever runs Pranjal OS day to day. Everything here is under **Settings** (`/app/settings`).

## First week

1. **Organisation profile**: company name, RERA agent number, GST, offices. The website footer and documents use it.
2. **Branches and teams**: one branch per office; teams for sales, rentals, callers, front desk.
3. **People**: invite each person with their role. Roles decide what they can see (own, team, branch or everything)
   and do. Adjust the defaults in **Roles and permissions**; every change is written to the audit log.
4. **Pipelines and stages** for resale, rental and new projects; **Lead routing** rules (round robin, by locality,
   by source) and response time targets.
5. **Message templates**: WhatsApp templates need Meta approval and SMS templates need a DLT id before they can be
   sent live. Until then sends use the mock.
6. **Integrations**: connect portals, Meta and Google lead forms, telephony. Copy each webhook address and secret
   into the provider. See `docs/guides/integrations.md`.
7. **Walk-in kiosk**: pair the front desk tablet and print the door QR code.

## Every day

- **Dashboard** (`/app/dashboard`) shows the numbers for your role; directors can switch roles.
- **Approvals** wait on the screen they belong to: discounts above the limit and bookings on the booking, budget
  requests under Marketing, erasure under Privacy. Nobody can approve their own request.
- **Audit log** answers "who changed this". It cannot be edited or deleted, even by a director.

## Security

- **Security and sessions** shows who is signed in where. Sign out a lost phone from there.
- After eight wrong passwords for one email (or 40 from one network) in 15 minutes, sign-in waits up to 15 minutes; the person can use
  an email link instead.
- **API keys**: give each integration its own key with only the scopes it needs, and revoke keys you no longer use.
- Keep `DATA_ENCRYPTION_KEY` backed up outside the hosting provider. Without it, stored webhook secrets cannot be
  read and must be rotated.

## Privacy and consent (DPDP)

`/app/settings/privacy`:

- **Log a request** when someone asks for a copy of their data, a correction, erasure or to stop messages. Confirm
  it is them first (reply from the number or email on file). Each request gets a due date.
- **Copy of data**: press *Download data* to get a JSON file to send them. The download is audited.
- **Erasure** needs a second director to approve. Approval removes their name, numbers, emails, address and
  message text, withdraws every consent and hides the contact. Bookings, invoices and payments stay, because tax
  and accounting law requires it.
- **Consent today** shows how many people have given or withdrawn each purpose. Consent records are never edited;
  a withdrawal is a new record.
- **Retention**: contacts with no activity for `RETENTION_MONTHS` (36 by default) and no booking, lease or property
  are counted each night; with `RETENTION_AUTO_ERASE=true` they are anonymised automatically.
- The public page `/legal/grievance` tells customers how to reach the grievance officer. Fill in the officer's name
  and email before go-live; the text in [brackets] across the legal pages also needs legal review.

## Compliance built in

- Calls: numbers on the DND list are skipped for promotional calling lists, and promotional lists stay locked until
  a 140-series caller ID is set.
- Listings: descriptions are checked for discriminatory wording (religion, caste, diet, marital status and so on)
  before they are published. Project listings need a MahaRERA number.
- Messages: opt-outs (STOP, unsubscribe links) are honoured on every channel before any send.
