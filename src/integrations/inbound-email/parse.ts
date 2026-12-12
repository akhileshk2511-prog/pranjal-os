// Inbound portal lead emails. Many portals (and small ones always) send leads only by email.
// Mail is forwarded to a tracking address (for example leads+99acres@in.pranjal.example) and arrives
// here as JSON from an inbound-parse service (Postmark, SendGrid, SES). Templates below pull the
// fields out of the plain-text body. Verify each against a real email at go-live.
import { createHash } from 'node:crypto';
import { mapIntent } from '@/integrations/portals/parse';
import { PORTAL_SPECS } from '@/integrations/portals/specs';
import type { ParseResult, PortalKey } from '@/integrations/portals/types';

export interface InboundEmail {
  messageId?: string;
  to: string;
  from: string;
  subject: string;
  text: string;
}

interface Template {
  portal: PortalKey;
  /** Matches the sender address or subject. */
  detect: RegExp;
}

export const EMAIL_TEMPLATES: Template[] = [
  { portal: '99acres', detect: /99acres/i },
  { portal: 'magicbricks', detect: /magicbricks/i },
  { portal: 'housing', detect: /housing\.com|housing/i },
  { portal: 'nobroker', detect: /nobroker/i },
  { portal: 'squareyards', detect: /square\s?yards/i },
  { portal: 'makaan', detect: /makaan/i },
  { portal: 'commonfloor', detect: /commonfloor/i },
  { portal: 'sulekha', detect: /sulekha/i },
  { portal: 'quikr', detect: /quikr/i },
];

const FIELD = (labels: string): RegExp => new RegExp(`^\\s*(?:${labels})\\s*[:\\-]\\s*(.+)$`, 'im');
const RX = {
  name: FIELD('name|sender name|buyer name|customer name|contact name'),
  phone: FIELD('mobile|phone|contact number|mobile no\\.?|contact'),
  email: FIELD('e-?mail|email id'),
  listingRef: FIELD('property id|listing id|ad id|prop id'),
  project: FIELD('project|project name|society'),
  locality: FIELD('locality|location|area'),
  intent: FIELD('requirement|looking to|query type|transaction|need'),
  budget: FIELD('budget|price'),
  message: FIELD('message|comments|query|remarks'),
};

function grab(rx: RegExp, text: string): string | undefined {
  const m = rx.exec(text);
  return m?.[1]?.trim() || undefined;
}

export function detectPortal(e: InboundEmail): PortalKey | null {
  for (const t of EMAIL_TEMPLATES) if (t.detect.test(e.from) || t.detect.test(e.subject)) return t.portal;
  // Plus-addressing on the tracking mailbox: leads+99acres@...
  const plus = /\+([a-z0-9]+)@/i.exec(e.to)?.[1]?.toLowerCase();
  if (plus && plus in PORTAL_SPECS) return plus as PortalKey;
  return null;
}

export function emailIdempotencyKey(e: InboundEmail): string {
  if (e.messageId) return `msg:${e.messageId}`;
  return 'sha:' + createHash('sha256').update(`${e.from}\n${e.subject}\n${e.text}`).digest('hex').slice(0, 32);
}

export function parseLeadEmail(e: InboundEmail): ParseResult & { portal?: PortalKey | null } {
  const portal = detectPortal(e);
  const text = e.text.replace(/\r/g, '');
  const phoneRaw = grab(RX.phone, text) ?? /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/.exec(text)?.[0];
  if (!phoneRaw) return { ok: false, error: 'No phone number found in the email', portal };
  const spec = portal ? PORTAL_SPECS[portal] : null;
  const name = grab(RX.name, text);
  const email = grab(RX.email, text)?.match(/[^\s<>]+@[^\s<>]+\.[a-z]{2,}/i)?.[0];
  return {
    ok: true,
    portal,
    lead: {
      externalId: emailIdempotencyKey(e),
      name: name && name.length >= 2 ? name : `${spec?.name ?? 'Email'} enquiry`,
      phone: phoneRaw,
      email,
      message: grab(RX.message, text) ?? e.subject,
      intent: mapIntent(grab(RX.intent, text) ?? e.subject, spec?.intentMap ?? { rent: 'rent', buy: 'buy', sale: 'buy', lease: 'lease' }),
      hints: {
        listingRef: grab(RX.listingRef, text),
        project: grab(RX.project, text),
        locality: grab(RX.locality, text),
        budget: grab(RX.budget, text),
      },
      subSource: 'email',
    },
  };
}

/** Clearly fake sample email for tests and the Playground. */
export function emailFixture(portal: PortalKey, o: { to: string; name: string; phone10: string; email: string; locality?: string }): InboundEmail {
  const spec = PORTAL_SPECS[portal];
  return {
    messageId: `<sample-${Date.now()}-${Math.round(Math.random() * 1e6)}@example.com>`,
    to: o.to,
    from: `leads@${spec.key}.example.com`,
    subject: `New enquiry on ${spec.name} for your property (sample)`,
    text: [
      `You have received a new enquiry on ${spec.name}.`,
      '',
      `Name: ${o.name}`,
      `Mobile: +91 ${o.phone10.slice(0, 5)} ${o.phone10.slice(5)}`,
      `Email: ${o.email}`,
      `Requirement: Rent`,
      `Locality: ${o.locality ?? 'Oshiwara'}`,
      `Property ID: SAMPLE-${o.phone10.slice(-4)}`,
      `Message: Please call after 6 pm (sample)`,
    ].join('\n'),
  };
}
