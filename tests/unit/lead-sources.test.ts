// Pure adapter tests: every portal parser with its fixture, signature and token checks, inbound email templates,
// Meta field mapping, Google and click-to-WhatsApp parsing, and the ingest normaliser.
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ctwaFixture, googleFixture, mapMetaLead, mockMetaLead, parseCtwaMessage, parseGoogleLead, verifyGoogleKey, verifyMetaSignature,
  type MetaFormMapping,
} from '@/integrations/ads';
import { detectPortal, emailFixture, emailIdempotencyKey, parseLeadEmail } from '@/integrations/inbound-email';
import { PORTAL_KEYS, PORTAL_SPECS, copyForPortal, type ExportableListing, fakePerson, feedRow, hmacHex, parsePortalPayload, portalFixture, verifyPush } from '@/integrations/portals';
import { bodyHash, hintLines, metaChanges, normalizeEvent, toCaptureInput, type NormalizeDeps } from '@/modules/lead-sources/normalize';
import { PROVIDERS, PROVIDER_BY_KEY } from '@/modules/lead-sources/providers';
import { captureSchema } from '@/modules/leads/capture-schema';

const person = fakePerson(4242);
const deps: NormalizeDeps = { fetchMetaLead: async () => null, metaMappings: {}, live: false };

describe('portal parsers', () => {
  it.each(PORTAL_KEYS)('%s fixture parses to a normalised lead', (portal) => {
    const r = parsePortalPayload(portal, portalFixture(portal, { id: `T-${portal}-1`, person, intent: 'rent', locality: 'Oshiwara' }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lead.externalId).toBe(`T-${portal}-1`);
    expect(r.lead.name).toBe(person.name);
    expect(r.lead.phone.replace(/\D/g, '').slice(-10)).toBe(person.phone10);
    expect(r.lead.intent).toBe('rent');
    expect(r.lead.hints.locality ?? r.lead.message ?? '').toMatch(/Oshiwara|sample/i);
  });

  it.each(PORTAL_KEYS)('%s buy fixture maps intent to buy', (portal) => {
    const r = parsePortalPayload(portal, portalFixture(portal, { id: 'B1', person, intent: 'buy' }));
    expect(r.ok && r.lead.intent).toBe('buy');
  });

  it('rejects a payload without a phone', () => {
    expect(parsePortalPayload('99acres', { QueryID: 'x', SenderName: 'No Phone' }).ok).toBe(false);
  });

  it('every portal has a source key and the Square Yards key matches the seeded source', () => {
    for (const k of PORTAL_KEYS) expect(PORTAL_SPECS[k].sourceKey.length).toBeGreaterThan(1);
    expect(PORTAL_SPECS.squareyards.sourceKey).toBe('square_yards');
  });

  it('outbound copy and feed rows contain no em dash', () => {
    const l: ExportableListing = {
      code: 'PP-R-1', title: '2 BHK in Lokhandwala (sample)', listingType: 'rent', propertyType: 'apartment', bhk: 2, carpetSqft: 650, builtUpSqft: 850,
      pricePaise: null, rentPaise: 8_500_000, depositPaise: 25_500_000, maintenancePaise: null, furnishing: 'semi', floor: 7, totalFloors: 14, facing: null,
      parking: '1 covered', buildingName: 'Sample Heights', microMarketName: 'Lokhandwala', availableFrom: null, description: 'Sample listing', amenities: ['Lift'],
      reraNumber: null, url: null,
    };
    for (const k of PORTAL_KEYS) {
      expect(copyForPortal(k, l)).not.toContain('\u2014');
      expect(JSON.stringify(feedRow(k, l))).not.toContain('\u2014');
    }
  });
});

describe('push verification', () => {
  const secret = 'test-secret-123';
  const raw = JSON.stringify({ a: 1 });
  it('token mode accepts header or query token and rejects others', () => {
    expect(verifyPush({ mode: 'token', secret, rawBody: raw, headerValue: secret, queryToken: null })).toBe(true);
    expect(verifyPush({ mode: 'token', secret, rawBody: raw, headerValue: null, queryToken: secret })).toBe(true);
    expect(verifyPush({ mode: 'token', secret, rawBody: raw, headerValue: 'nope', queryToken: null })).toBe(false);
    expect(verifyPush({ mode: 'token', secret: '', rawBody: raw, headerValue: '', queryToken: null })).toBe(false);
  });
  it('hmac mode checks the body signature, with or without the sha256= prefix', () => {
    const sig = hmacHex(secret, raw);
    expect(verifyPush({ mode: 'hmac', secret, rawBody: raw, headerValue: sig, queryToken: null })).toBe(true);
    expect(verifyPush({ mode: 'hmac', secret, rawBody: raw, headerValue: `sha256=${sig}`, queryToken: null })).toBe(true);
    expect(verifyPush({ mode: 'hmac', secret, rawBody: raw + ' ', headerValue: sig, queryToken: null })).toBe(false);
  });
  it('Meta X-Hub-Signature-256 and Google key', () => {
    const good = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
    expect(verifyMetaSignature(secret, raw, good)).toBe(true);
    expect(verifyMetaSignature(secret, raw, 'sha256=00')).toBe(false);
    expect(verifyMetaSignature(secret, raw, null)).toBe(false);
    expect(verifyGoogleKey(secret, secret)).toBe(true);
    expect(verifyGoogleKey(secret, 'other')).toBe(false);
    expect(verifyGoogleKey(secret, undefined)).toBe(false);
  });
});

describe('inbound email', () => {
  it('parses a portal lead email and detects the portal', () => {
    const e = emailFixture('99acres', { to: 'leads@example.com', ...person, locality: 'Versova' });
    expect(detectPortal(e)).toBe('99acres');
    const r = parseLeadEmail(e);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lead.name).toBe(person.name);
    expect(r.lead.phone.replace(/\D/g, '').slice(-10)).toBe(person.phone10);
    expect(r.lead.hints.locality).toBe('Versova');
    expect(r.lead.intent).toBe('rent');
  });
  it('idempotency key prefers Message-ID and is stable otherwise', () => {
    const e = { to: 'a@example.com', from: 'b@example.com', subject: 's', text: 't' };
    expect(emailIdempotencyKey({ ...e, messageId: '<m1>' })).toBe('msg:<m1>');
    expect(emailIdempotencyKey(e)).toBe(emailIdempotencyKey({ ...e }));
  });
  it('fails cleanly when there is no phone', () => {
    expect(parseLeadEmail({ to: 'a@example.com', from: 'x@example.com', subject: 'Hi', text: 'No number here' }).ok).toBe(false);
  });
});

describe('Meta field mapping', () => {
  const lead = mockMetaLead('mock_form_rent_2bhk', { id: 'L1', ...person, locality: 'Andheri West' });
  it('maps default fields and keeps unmapped answers in the message', () => {
    const n = mapMetaLead(lead, null);
    expect(n.name).toBe(person.name);
    expect(n.phone).toBe(`+91${person.phone10}`);
    expect(n.email).toBe(person.email);
    expect(n.message).toMatch(/preferred area: Andheri West/);
    expect(n.utm?.utmSource).toBe('instagram');
    expect(n.utm?.utmCampaign).toBe(lead.campaign_name);
  });
  it('applies a saved mapping: custom questions, sub-source, intent and UTM override', () => {
    const m: MetaFormMapping = {
      formId: 'mock_form_rent_2bhk', pageId: 'p', formName: 'Rent form', enabled: true, sourceKey: 'meta_lead_ads', subSource: 'Dec rentals',
      intent: 'rent', fields: { preferred_area: 'locality', monthly_budget: 'budget', email: 'ignore' }, utm: { utmCampaign: 'RENT-DEC' },
    };
    const n = mapMetaLead(lead, m);
    expect(n.hints.locality).toBe('Andheri West');
    expect(n.hints.budget).toMatch(/80K/);
    expect(n.email).toBeUndefined();
    expect(n.subSource).toBe('Dec rentals');
    expect(n.intent).toBe('rent');
    expect(n.utm?.utmCampaign).toBe('RENT-DEC');
  });
  it('extracts leadgen changes from a webhook body', () => {
    const body = { entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: 'a', form_id: 'f' } }, { field: 'feed', value: { leadgen_id: 'x' } }] }] };
    expect(metaChanges(body).map((c) => c.leadgen_id)).toEqual(['a']);
    expect(metaChanges(null)).toEqual([]);
  });
});

describe('Google and click-to-WhatsApp', () => {
  it('parses a Google lead form webhook', () => {
    const r = parseGoogleLead(googleFixture({ id: 'G1', ...person, key: 'k' }));
    expect(r.ok && r.lead.externalId).toBe('G1');
    expect(r.ok && r.lead.utm?.gclid).toBe('sample-gclid-123');
    expect(r.ok && r.lead.message).toMatch(/Versova/);
  });
  it('parses a click-to-WhatsApp referral', () => {
    const f = ctwaFixture({ id: 'wamid.1', name: person.name, phone10: person.phone10 });
    const n = parseCtwaMessage(f.message, f.contact);
    expect(n.phone).toBe(`+91${person.phone10}`);
    expect(n.subSource).toMatch(/^Ad: /);
    expect(n.utm?.fbclid).toBe('sample-ctwa-clid');
  });
});

describe('ingest normaliser', () => {
  it('portal payload to a valid captureLead input with the right source', async () => {
    const o = await normalizeEvent('99acres', { kind: 'portal', body: portalFixture('99acres', { id: 'Q1', person }) }, deps);
    expect(o.status).toBe('ok');
    if (o.status !== 'ok') return;
    const input = toCaptureInput({ orgId: '00000000-0000-4000-8000-000000000000', provider: '99acres', lead: o.lead });
    expect(input.source).toBe('99acres');
    expect(input.externalId).toBe('Q1');
    expect(input.consentSource).toBe('portal:99acres');
    expect(input.message).toMatch(/Listing ref: A99-SAMPLE-1/);
    expect(captureSchema.safeParse(input).success).toBe(true);
  });
  it('Square Yards lands under square_yards', async () => {
    const o = await normalizeEvent('squareyards', { kind: 'portal', body: portalFixture('squareyards', { id: 'S1', person }) }, deps);
    if (o.status !== 'ok') throw new Error('expected ok');
    expect(toCaptureInput({ orgId: '00000000-0000-4000-8000-000000000000', provider: 'squareyards', lead: o.lead }).source).toBe('square_yards');
  });
  it('Meta: embedded mock lead in mock mode, switched-off form ignored, live mode refuses the embedded lead', async () => {
    const lead = mockMetaLead('f1', { id: 'M1', ...person });
    const change = { leadgen_id: 'M1', form_id: 'f1', mock_lead: lead };
    const ok = await normalizeEvent('meta', { kind: 'meta', change }, deps);
    expect(ok.status).toBe('ok');
    const off = await normalizeEvent('meta', { kind: 'meta', change }, { ...deps, metaMappings: { f1: { formId: 'f1', pageId: 'p', formName: 'Off form', enabled: false, sourceKey: 'meta_lead_ads', fields: {} } } });
    expect(off.status).toBe('ignored');
    const live = await normalizeEvent('meta', { kind: 'meta', change }, { ...deps, live: true });
    expect(live.status).toBe('failed');
  });
  it('email: portal detected sets the portal source key', async () => {
    const o = await normalizeEvent('email', { kind: 'email', email: emailFixture('magicbricks', { to: 'x@example.com', ...person }) }, deps);
    expect(o.status === 'ok' && o.sourceKey).toBe('magicbricks');
  });
  it('ctwa: a plain message without an ad referral is ignored', async () => {
    const f = ctwaFixture({ id: 'w2', name: person.name, phone10: person.phone10 });
    const o = await normalizeEvent('ctwa', { kind: 'ctwa', message: { ...f.message, referral: undefined } }, deps);
    expect(o.status).toBe('ignored');
  });
  it('drops an invalid email instead of failing the capture', () => {
    const input = toCaptureInput({ orgId: '00000000-0000-4000-8000-000000000000', provider: 'google', lead: { externalId: 'x', name: 'Sample Person', phone: '+919000060001', email: 'not an email', hints: {} } });
    expect(input.email).toBeUndefined();
    expect(captureSchema.safeParse(input).success).toBe(true);
  });
  it('hint lines and body hash', () => {
    expect(hintLines({ externalId: 'x', name: 'n', phone: 'p', hints: { bhk: '2', city: 'Mumbai' } })).toEqual(['BHK: 2', 'City: Mumbai']);
    expect(bodyHash('a')).toBe(bodyHash('a'));
    expect(bodyHash('a')).not.toBe(bodyHash('b'));
  });
  it('provider registry covers the nine portals plus Meta, Google, CTWA and email', () => {
    expect(PROVIDERS).toHaveLength(13);
    expect(PROVIDER_BY_KEY.meta.webhookPath).toBe('/api/webhooks/meta');
  });
});
