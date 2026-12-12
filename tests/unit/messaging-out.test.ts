// M7 lane B pure logic: templates, DLT/SMS rules, consent eligibility, share text, email HTML, signed tokens.
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { inPromotionalWindow, matchesDlt, smsSegments, toDltPattern, validateSmsSend } from '@/integrations/sms/dlt';
import { MockSms } from '@/integrations/sms/mock';
import { placeholders, renderTemplate, templateParams, toWhatsAppNumbered, textToHtml, htmlToText } from '@/modules/templates/render';
import { lintTemplate } from '@/modules/templates/validate';
import { checkEligibility, addressFor, type RecipientFacts } from '@/modules/outbound/eligibility';
import { composeShareText, linksBlock, linksInline, newShareCode, shareSummary } from '@/modules/shares/format';
import { renderEmailHtml, renderEmailText } from '@/modules/email-campaigns/render';

describe('SMS and DLT', () => {
  it('counts GSM-7 and Unicode parts', () => {
    expect(smsSegments('a'.repeat(160))).toMatchObject({ segments: 1, encoding: 'gsm7' });
    expect(smsSegments('a'.repeat(161)).segments).toBe(2);
    expect(smsSegments('{'.repeat(80)).segments).toBe(1); // extension chars count double
    expect(smsSegments('₹ price').encoding).toBe('unicode');
    expect(smsSegments('₹'.repeat(71)).segments).toBe(2);
  });

  it('turns placeholders into a DLT pattern and matches rendered text', () => {
    const body = 'Hi {{first_name}}, your visit with {{agent_name}} is tomorrow. Pranjal Properties';
    expect(toDltPattern(body)).toBe('Hi {#var#}, your visit with {#var#} is tomorrow. Pranjal Properties');
    expect(matchesDlt(body, 'Hi Rohan, your visit with Asha Iyer is tomorrow. Pranjal Properties')).toBe(true);
    expect(matchesDlt(body, 'Hi Rohan, your visit is tomorrow. Pranjal Properties')).toBe(false);
    expect(matchesDlt(body, `Hi ${'x'.repeat(31)}, your visit with A is tomorrow. Pranjal Properties`)).toBe(false);
  });

  it('keeps promotional SMS inside 09:00 to 21:00 IST', () => {
    expect(inPromotionalWindow(new Date('2026-03-10T04:00:00Z'))).toBe(true); // 09:30 IST
    expect(inPromotionalWindow(new Date('2026-03-10T15:31:00Z'))).toBe(false); // 21:01 IST
    expect(inPromotionalWindow(new Date('2026-03-10T03:00:00Z'))).toBe(false); // 08:30 IST
  });

  it('validates DLT headers', () => {
    expect(validateSmsSend({ senderId: 'PRNJAL', dltTemplateId: '1007000000000000101', kind: 'service_implicit' })).toBeNull();
    expect(validateSmsSend({ senderId: 'PRNJAL', dltTemplateId: null, kind: 'service_implicit' })).toMatch(/DLT template id/);
    expect(validateSmsSend({ senderId: 'PRNJAL', dltTemplateId: '1', kind: 'promotional' })).toMatch(/6 digits/);
  });

  it('mock SMS never leaves the machine and fails numbers ending 0000', async () => {
    const m = new MockSms();
    expect(m.live).toBe(false);
    expect((await m.send({ to: '+919000012345', body: 'hi', senderId: 'PRNJAL', dltTemplateId: '1', kind: 'service_implicit' })).status).toBe('sent');
    expect((await m.send({ to: '+919000010000', body: 'hi', senderId: 'PRNJAL', dltTemplateId: '1', kind: 'service_implicit' })).status).toBe('failed');
  });
});

describe('templates', () => {
  const vars = [{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }];
  it('renders fields, fallbacks and direct field paths', () => {
    expect(renderTemplate('Hi {{first_name}}', { 'contact.firstName': 'Rohan' }, vars)).toBe('Hi Rohan');
    expect(renderTemplate('Hi {{first_name}}', { 'contact.firstName': '  ' }, vars)).toBe('Hi there');
    expect(renderTemplate('From {{org.name}}', { 'org.name': 'Pranjal Properties' })).toBe('From Pranjal Properties');
    expect(renderTemplate('{{ unknown }}!', {})).toBe('!');
  });
  it('lists placeholders and numbers them for WhatsApp', () => {
    const body = 'Hi {{first_name}}, {{agent_name}} here. Bye {{first_name}}';
    expect(placeholders(body)).toEqual(['first_name', 'agent_name']);
    expect(toWhatsAppNumbered(body).body).toBe('Hi {{1}}, {{2}} here. Bye {{1}}');
    expect(templateParams(body, { 'contact.firstName': 'Rohan', 'agent.fullName': 'Asha' }, [...vars, { key: 'agent_name', field: 'agent.fullName', fallback: '' }])).toEqual(['Rohan', 'Asha']);
  });
  it('lints per channel', () => {
    const base = { name: 'ok_name', category: 'utility' as const, variables: vars };
    expect(lintTemplate({ ...base, channel: 'whatsapp', body: 'Hi {{first_name}}, all set.' }).errors).toEqual([]);
    expect(lintTemplate({ ...base, channel: 'whatsapp', body: 'Hi there — ok' }).errors.join()).toMatch(/em dash/);
    expect(lintTemplate({ ...base, channel: 'whatsapp', body: 'Thanks {{first_name}}' }).errors.join()).toMatch(/starts or ends/);
    expect(lintTemplate({ ...base, channel: 'whatsapp', body: 'Hi {{nope}}, ok' }).errors.join()).toMatch(/not mapped/);
    expect(lintTemplate({ ...base, channel: 'email', body: 'Hello' }).errors.join()).toMatch(/subject/);
    const sms = lintTemplate({ ...base, channel: 'sms', body: 'Hi {{first_name}}, visit tomorrow.' });
    expect(sms.dltPattern).toBe('Hi {#var#}, visit tomorrow.');
    expect(sms.warnings.join()).toMatch(/DLT template id/);
    expect(lintTemplate({ ...base, name: 'Bad Name', channel: 'sms', body: 'x' }).errors.join()).toMatch(/Name/);
  });
  it('converts text to email html and back', () => {
    const html = textToHtml('Hi <b>\n\nSee https://example.com/x');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('<a href="https://example.com/x">');
    expect(htmlToText(html)).toContain('See https://example.com/x');
  });
});

describe('consent eligibility', () => {
  const f = (o: Partial<RecipientFacts> = {}): RecipientFacts => ({ address: '+919000012345', doNotContact: false, dnd: false, consents: { marketing: 'granted' }, suppressions: [], ...o });
  it('allows service messages without marketing consent, but not marketing', () => {
    expect(checkEligibility('whatsapp', 'service', f({ consents: {} }))).toEqual({ ok: true });
    expect(checkEligibility('whatsapp', 'marketing', f({ consents: {} }))).toEqual({ ok: false, reason: 'no_consent' });
    expect(checkEligibility('whatsapp', 'marketing', f({ consents: { whatsapp: 'granted' } }))).toEqual({ ok: true });
  });
  it('opt-outs, withdrawals and do-not-contact always win', () => {
    expect(checkEligibility('whatsapp', 'service', f({ suppressions: [{ reason: 'opt_out', channel: 'whatsapp' }] }))).toEqual({ ok: false, reason: 'opted_out' });
    expect(checkEligibility('whatsapp', 'service', f({ suppressions: [{ reason: 'opt_out', channel: 'sms' }] }))).toEqual({ ok: true });
    expect(checkEligibility('sms', 'marketing', f({ suppressions: [{ reason: 'opt_out', channel: null }] }))).toEqual({ ok: false, reason: 'opted_out' });
    expect(checkEligibility('whatsapp', 'marketing', f({ consents: { marketing: 'withdrawn', whatsapp: 'granted' } }))).toEqual({ ok: false, reason: 'opted_out' });
    expect(checkEligibility('email', 'service', f({ consents: { email: 'withdrawn' } }))).toEqual({ ok: false, reason: 'opted_out' });
    expect(checkEligibility('whatsapp', 'service', f({ doNotContact: true }))).toEqual({ ok: false, reason: 'do_not_contact' });
    expect(checkEligibility('email', 'marketing', f({ address: null }))).toEqual({ ok: false, reason: 'invalid' });
    expect(checkEligibility('email', 'marketing', f({ suppressions: [{ reason: 'bounced', channel: 'email' }] }))).toEqual({ ok: false, reason: 'bounced' });
  });
  it('DND blocks promotional SMS only', () => {
    expect(checkEligibility('sms', 'marketing', f({ dnd: true }))).toEqual({ ok: false, reason: 'dnd' });
    expect(checkEligibility('sms', 'service', f({ dnd: true }))).toEqual({ ok: true });
    expect(checkEligibility('whatsapp', 'marketing', f({ suppressions: [{ reason: 'dnd_registry', channel: null }] }))).toEqual({ ok: false, reason: 'dnd' });
  });
  it('picks the address per channel', () => {
    const c = { primaryPhone: '+919000011111', whatsappPhone: '+919000022222', primaryEmail: ' A@Example.com ' };
    expect(addressFor('whatsapp', c)).toBe('+919000022222');
    expect(addressFor('sms', c)).toBe('+919000011111');
    expect(addressFor('email', c)).toBe('a@example.com');
  });
});

describe('share text', () => {
  const lines = [
    { title: 'Sea view flat', bhk: 2, locality: 'Lokhandwala', pricePaise: 1_25_00_000_00, rentPaise: null, url: 'https://x.test/s/AAAAAAAAAA' },
    { title: 'Garden flat', bhk: 1, locality: 'Versova', pricePaise: null, rentPaise: 45_000_00, url: 'https://x.test/s/BBBBBBBBBB' },
  ];
  it('summarises and numbers listings', () => {
    expect(shareSummary(lines[0]!)).toBe('2 BHK in Lokhandwala, ₹1.25 Cr');
    expect(shareSummary(lines[1]!)).toMatch(/^1 BHK in Versova, ₹45(,000|K)\/month$/);
    expect(linksBlock(lines)).toMatch(/^1\. 2 BHK in Lokhandwala, ₹1\.25 Cr\nhttps:\/\/x\.test\/s\/AAAAAAAAAA\n\n2\. /);
    expect(linksInline(lines)).not.toContain('\n');
    expect(linksBlock([lines[0]!])).not.toMatch(/^1\./);
  });
  it('greets with a fallback and signs off', () => {
    const t = composeShareText({ firstName: null, agentName: 'Asha Iyer', orgName: 'Pranjal Properties', lines });
    expect(t.startsWith('Hi there, Here are 2 homes')).toBe(true);
    expect(t.endsWith('Asha Iyer, Pranjal Properties')).toBe(true);
    expect(t).not.toContain('—');
    expect(composeShareText({ firstName: 'Rohan', agentName: 'A', orgName: 'B', lines, note: 'As promised:' })).toContain('Hi Rohan, As promised:');
  });
  it('makes 10 character base62 codes', () => {
    const code = newShareCode(new Uint8Array([0, 61, 62, 255, 10, 36, 7, 8, 9, 100]));
    expect(code).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(code.slice(0, 3)).toBe('0z0');
  });
});

describe('email html', () => {
  const d = {
    subject: 'Homes <for> you', preheader: 'Pre', intro: 'Hi Rohan,\n\nLine two', outro: 'Bye',
    cards: [{ title: '2 BHK in Lokhandwala', subtitle: 'Sea view flat, Lokhandwala', price: '₹1.25 Cr', imageUrl: 'https://x.test/a.webp', url: 'https://x.test/p' }],
    cta: { label: 'See all', url: 'https://x.test/all' }, orgName: 'Pranjal Properties', address: 'Andheri West, Mumbai', unsubscribeUrl: 'https://x.test/u/t',
  };
  it('escapes, includes unsubscribe and wraps links for tracking', () => {
    const html = renderEmailHtml({ ...d, pixelUrl: 'https://x.test/px', wrap: (u) => `https://x.test/c?u=${encodeURIComponent(u)}` });
    expect(html).toContain('Homes &lt;for&gt; you');
    expect(html).toContain('href="https://x.test/u/t"');
    expect(html).toContain('https://x.test/c?u=https%3A%2F%2Fx.test%2Fp');
    expect(html).toContain('https://x.test/px');
    expect(html).not.toContain('—');
    expect(renderEmailText(d)).toContain('Unsubscribe: https://x.test/u/t');
  });
});

describe('signed tokens', () => {
  it('round-trips unsubscribe tokens and rejects tampering', async () => {
    process.env.AUTH_SECRET ??= 'test-secret-at-least-16-chars';
    const { unsubscribeToken, verifyUnsubscribeToken, signClick, verifyClick } = await import('@/modules/outbound/signing');
    const p = { orgId: '0190a1b2-0000-7000-8000-000000000001', contactId: '0190a1b2-0000-7000-8000-000000000002', channel: 'email' as const };
    const t = unsubscribeToken(p);
    expect(verifyUnsubscribeToken(t)).toEqual(p);
    expect(verifyUnsubscribeToken(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'))).toBeNull();
    const s = signClick('AbCdEfGhIj', 'https://x.test/p');
    expect(verifyClick('AbCdEfGhIj', 'https://x.test/p', s)).toBe(true);
    expect(verifyClick('AbCdEfGhIj', 'https://evil.test/p', s)).toBe(false);
  });
});
