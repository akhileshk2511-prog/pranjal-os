'use server';
// Integrations Playground (dev and director only): fires clearly fake sample leads at our own webhook routes,
// signed exactly as the real provider would sign them, so the whole path (verify, idempotency, capture,
// routing, realtime) runs end to end. Fake numbers only (+91 90000 6XXXX), example.com emails.
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { withOrg } from '@/db/client';
import { contacts, conversations, trackingEmails, trackingNumbers } from '@/db/schema';
import { ctwaFixture, googleFixture, mockMetaLead, MOCK_PAGES } from '@/integrations/ads';
import { emailFixture } from '@/integrations/inbound-email';
import { PORTAL_SPECS, fakePerson, hmacHex, isPortalKey, portalFixture } from '@/integrations/portals';
import { simulateInbound, simulateMissed } from '@/integrations/telephony';
import { cloudInboundFixture } from '@/integrations/whatsapp/cloud';
import type { ActionResult } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { playgroundAllowed } from './access';
import { providerSecret } from './ingest';
import { eventResults, latestLeadForPhone, type EventResult } from './queries';

export type PlaygroundKind =
  | '99acres' | 'magicbricks' | 'housing' | 'nobroker' | 'squareyards'
  | 'meta' | 'google' | 'ctwa' | 'email' | 'call' | 'missed_call' | 'whatsapp_reply';

export interface FireResult {
  kind: PlaygroundKind;
  seed: number;
  phone10: string;
  startedAt: string;
  eventIds: string[];
  duplicate: boolean;
  httpStatus: number | null;
  note?: string;
}

async function guard(): Promise<Session | null> {
  const s = await requireSession();
  return playgroundAllowed(s) ? s : null;
}

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
}

const sig = (secret: string, raw: string): string => `sha256=${hmacHex(secret, raw)}`;

export async function fireSample(input: { kind: PlaygroundKind; seed?: number }): Promise<ActionResult<FireResult>> {
  const s = await guard();
  if (!s) return { ok: false, error: 'The Playground is for directors in development only' };
  const kind = input.kind;
  const seed = input.seed ?? Math.floor(Math.random() * 1e9);
  const person = fakePerson(seed);
  const id = `pg-${kind}-${seed}`;
  const startedAt = new Date().toISOString();
  const base: Omit<FireResult, 'eventIds' | 'duplicate' | 'httpStatus'> = { kind, seed, phone10: person.phone10, startedAt };

  if (kind === 'whatsapp_reply') {
    // A customer replying on WhatsApp: the newest WhatsApp conversation we messaged (or a fake new number) writes back
    // through the signed WhatsApp webhook, so it lands in the inbox and on the lead timeline in realtime.
    const { secret } = await providerSecret(s.orgId, 'ctwa');
    if (!secret) return { ok: false, error: 'Click-to-WhatsApp is disconnected, so the WhatsApp webhook has no secret' };
    const recent = await withOrg({ orgId: s.orgId }, async (tx) => {
      const [c] = await tx
        .select({ address: conversations.channelAddress, name: contacts.fullName })
        .from(conversations)
        .leftJoin(contacts, eq(contacts.id, conversations.contactId))
        .where(and(eq(conversations.channel, 'whatsapp'), isNull(conversations.deletedAt), sql`${conversations.channelAddress} like '+9190000%'`))
        .orderBy(desc(conversations.lastMessageAt))
        .limit(1);
      return c ?? null;
    });
    const from = recent?.address ?? `+91${person.phone10}`;
    const raw = JSON.stringify(cloudInboundFixture({ id: `wamid.pg.${seed}`, from, name: recent?.name ?? person.name, text: 'Yes, still interested. Can we see it this weekend? (sample)' }));
    const res = await fetch(`${await origin()}/api/webhooks/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pranjal-simulated': '1', 'x-hub-signature-256': sig(secret, raw) }, body: raw, cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `WhatsApp webhook answered ${res.status}` };
    return { ok: true, data: { ...base, phone10: from.slice(-10), eventIds: [], duplicate: false, httpStatus: res.status, note: `Reply from ${recent?.name ?? 'a new number'} is in the Inbox.` } };
  }
  if (kind === 'call' || kind === 'missed_call') {
    const to = await withOrg({ orgId: s.orgId }, async (tx) => {
      const [n] = await tx.select({ number: trackingNumbers.number }).from(trackingNumbers).where(and(eq(trackingNumbers.isActive, true), isNull(trackingNumbers.deletedAt))).orderBy(asc(trackingNumbers.createdAt)).limit(1);
      return n?.number ?? '+912200000000';
    });
    const from = `+91${person.phone10}`;
    const r = kind === 'call' ? await simulateInbound({ orgId: s.orgId, from, to, talkSeconds: 30 }) : await simulateMissed({ orgId: s.orgId, from, to });
    return { ok: true, data: { ...base, eventIds: [], duplicate: false, httpStatus: null, note: `Simulated ${kind === 'call' ? 'answered' : 'missed'} call ${r.providerCallId} to ${to}` } };
  }

  const o = await origin();
  let url: string;
  let raw: string;
  const h: Record<string, string> = { 'content-type': 'application/json', 'x-pranjal-simulated': '1' };

  if (isPortalKey(kind)) {
    const spec = PORTAL_SPECS[kind];
    const { secret } = await providerSecret(s.orgId, kind);
    if (!secret) return { ok: false, error: `${spec.name} is disconnected. Connect it in Settings > Integrations.` };
    raw = JSON.stringify(portalFixture(kind, { id, person, intent: 'rent' }));
    h[spec.header] = spec.verify === 'hmac' ? sig(secret, raw) : secret;
    url = `${o}/api/webhooks/portals/${kind}`;
  } else if (kind === 'meta') {
    const { secret } = await providerSecret(s.orgId, 'meta');
    if (!secret) return { ok: false, error: 'Meta Lead Ads is disconnected' };
    const page = MOCK_PAGES[0]!;
    const form = page.forms[0]!;
    const lead = mockMetaLead(form.id, { id, ...person });
    raw = JSON.stringify({ object: 'page', entry: [{ id: page.id, time: Math.floor(Date.now() / 1000), changes: [{ field: 'leadgen', value: { leadgen_id: id, form_id: form.id, page_id: page.id, ad_id: lead.ad_id, created_time: Math.floor(Date.now() / 1000), mock_lead: lead } }] }] });
    h['x-hub-signature-256'] = sig(secret, raw);
    url = `${o}/api/webhooks/meta`;
  } else if (kind === 'google') {
    const { secret } = await providerSecret(s.orgId, 'google');
    if (!secret) return { ok: false, error: 'Google lead forms is disconnected' };
    raw = JSON.stringify(googleFixture({ id, ...person, key: secret }));
    url = `${o}/api/webhooks/google-leads`;
  } else if (kind === 'ctwa') {
    const { secret } = await providerSecret(s.orgId, 'ctwa');
    if (!secret) return { ok: false, error: 'Click-to-WhatsApp is disconnected' };
    const f = ctwaFixture({ id, name: person.name, phone10: person.phone10 });
    raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'mock_waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', contacts: [f.contact], messages: [f.message] } }] }] });
    h['x-hub-signature-256'] = sig(secret, raw);
    url = `${o}/api/webhooks/ctwa`;
  } else {
    const { secret } = await providerSecret(s.orgId, 'email');
    if (!secret) return { ok: false, error: 'Inbound lead email is disconnected' };
    const to = await withOrg({ orgId: s.orgId }, async (tx) => {
      const [e] = await tx.select({ address: trackingEmails.address }).from(trackingEmails).where(and(eq(trackingEmails.isActive, true), isNull(trackingEmails.deletedAt))).orderBy(asc(trackingEmails.createdAt)).limit(1);
      return e?.address ?? 'leads+99acres@example.com';
    });
    const mail = { ...emailFixture('99acres', { to, ...person }), messageId: `<${id}@example.com>` };
    raw = JSON.stringify(mail);
    h['x-api-key'] = secret;
    url = `${o}/api/webhooks/inbound-email`;
  }

  const res = await fetch(url, { method: 'POST', headers: h, body: raw, cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as { eventId?: string; duplicate?: boolean; events?: { eventId: string; duplicate: boolean }[]; error?: string };
  if (!res.ok) return { ok: false, error: `Webhook answered ${res.status}: ${body.error ?? 'error'}` };
  const events = body.events ?? (body.eventId ? [{ eventId: body.eventId, duplicate: !!body.duplicate }] : []);
  return { ok: true, data: { ...base, eventIds: events.map((e) => e.eventId), duplicate: events.some((e) => e.duplicate), httpStatus: res.status } };
}

export async function pollSample(input: { eventIds: string[]; phone10?: string; since?: string }): Promise<ActionResult<{ events: EventResult[]; callLead: EventResult['lead'] }>> {
  const s = await guard();
  if (!s) return { ok: false, error: 'Not allowed' };
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const events = await eventResults(tx, input.eventIds.slice(0, 10));
    const callLead = !input.eventIds.length && input.phone10 && input.since ? await latestLeadForPhone(tx, input.phone10, input.since) : null;
    return { ok: true as const, data: { events, callLead } };
  });
}
