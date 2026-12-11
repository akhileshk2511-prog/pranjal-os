// M4 C1: pure dedupe matching, merge planning, lead import parsing and the new lead schema.
import { describe, expect, it } from 'vitest';
import { leadRowSchema, parseMoneyToPaise } from '@/modules/imports/targets/leads-spec';
import { nameSimilarity, normaliseName, normalisePhoneKey, scoreCandidate } from '@/modules/leads/dedupe';
import { isOrphan } from '@/modules/leads/list-types';
import { planMerge } from '@/modules/leads/merge';
import { MERGE_FIELDS, newLeadInput, phoneDigits } from '@/modules/leads/schema';

const U = '01936f0e-0000-7000-8000-000000000001';

describe('phone normalisation', () => {
  it('reduces any Indian format to 10 digits', () => {
    for (const v of ['+91 90000 12345', '919000012345', '09000012345', '90000-12345', '(+91) 9000012345']) expect(normalisePhoneKey(v)).toBe('9000012345');
  });
  it('rejects partial or foreign numbers', () => {
    expect(normalisePhoneKey('90000')).toBeNull();
    expect(normalisePhoneKey('')).toBeNull();
    expect(phoneDigits('+1 415 555 0100 22')).toHaveLength(10); // trimmed to last 10, validation happens in the schema
    expect(newLeadInput.shape.phone.safeParse('+1 415 555 0100').success).toBe(false);
  });
});

describe('name similarity', () => {
  it('ignores case, punctuation and honorifics', () => {
    expect(normaliseName('  Mr. Rohan   KAPOOR ')).toBe('rohan kapoor');
    expect(nameSimilarity('Rohan Kapoor', 'rohan kapoor')).toBe(1);
  });
  it('scores near spellings high and different names low', () => {
    expect(nameSimilarity('Rohan Kapoor', 'Rohan Kapur')).toBeGreaterThan(0.45);
    expect(nameSimilarity('Rohan Kapoor', 'Meera Iyer')).toBeLessThan(0.15);
  });
});

describe('scoreCandidate', () => {
  const c = { fullName: 'Rohan Kapoor', phoneNormalized: '9000012345', primaryEmail: 'rohan@example.com', altEmails: ['r.k@example.com'] };
  it('treats the same phone as a certain match', () => {
    expect(scoreCandidate({ phone: '+91 90000 12345' }, c)).toEqual({ matchedOn: ['phone'], score: 100 });
  });
  it('matches exact email including alternates, case-insensitively', () => {
    expect(scoreCandidate({ email: 'ROHAN@example.com' }, c)?.matchedOn).toEqual(['email']);
    expect(scoreCandidate({ email: 'r.k@example.com' }, c)?.score).toBe(100);
  });
  it('flags a partial phone while typing, scaled by digits typed', () => {
    const six = scoreCandidate({ phone: '900001' }, c)!;
    const eight = scoreCandidate({ phone: '90000123' }, c)!;
    expect(six.matchedOn).toEqual(['phone_partial']);
    expect(eight.score).toBeGreaterThan(six.score);
    expect(eight.score).toBeLessThan(100);
  });
  it('name alone is only a hint, and adds to a phone hit', () => {
    const n = scoreCandidate({ name: 'Rohan Kapur' }, c)!;
    expect(n.matchedOn).toEqual(['name']);
    expect(n.score).toBeLessThan(70);
    expect(scoreCandidate({ name: 'Rohan Kapoor', phone: '9000012345' }, c)).toEqual({ matchedOn: ['phone', 'name'], score: 100 });
  });
  it('returns null when nothing matches', () => {
    expect(scoreCandidate({ phone: '9876543210', name: 'Meera Iyer', email: 'meera@example.com' }, c)).toBeNull();
  });
});

describe('planMerge', () => {
  const survivor = { fullName: 'Rohan Kapoor', primaryPhone: '+919000012345', primaryEmail: null, language: 'en', city: 'Mumbai', ownerUserId: null, notes: '' };
  const merged = { fullName: 'Rohan K', primaryPhone: '+919000099999', primaryEmail: 'rohan@example.com', language: 'hi', city: null, ownerUserId: U, notes: 'VIP' };
  it('keeps survivor values by default and fills its blanks from the merged record', () => {
    const { patch } = planMerge(survivor, merged, {}, MERGE_FIELDS);
    expect(patch).toEqual({ primaryEmail: 'rohan@example.com', ownerUserId: U, notes: 'VIP' });
  });
  it('honours explicit winners', () => {
    const { patch, plan } = planMerge(survivor, merged, { fullName: 'merged', primaryEmail: 'survivor', language: 'merged' }, MERGE_FIELDS);
    expect(patch.fullName).toBe('Rohan K');
    expect(patch.language).toBe('hi');
    expect('primaryEmail' in patch).toBe(false);
    expect(plan.find((p) => p.field === 'city')?.winner).toBe('survivor');
  });
});

describe('orphan rule', () => {
  it('is an orphan with no owner or an inactive owner', () => {
    expect(isOrphan({ ownerUserId: null, ownerActive: false })).toBe(true);
    expect(isOrphan({ ownerUserId: U, ownerActive: false })).toBe(true);
    expect(isOrphan({ ownerUserId: U, ownerActive: true })).toBe(false);
  });
});

describe('lead import rows', () => {
  it('parses Indian amounts', () => {
    expect(parseMoneyToPaise('1.5 Cr')).toBe(1.5e7 * 100);
    expect(parseMoneyToPaise('85 L')).toBe(85e5 * 100);
    expect(parseMoneyToPaise('45k')).toBe(45_000_00);
    expect(parseMoneyToPaise('₹ 65,000')).toBe(65_000_00);
    expect(parseMoneyToPaise('lots')).toBeNull();
  });
  it('maps a portal row and rejects a bad phone', () => {
    const ok = leadRowSchema.parse({ name: 'Sample Buyer Demo', phone: '+91 90000 81001', intent: 'Resale', bhk: '2 BHK', budget: '1.8 Cr', locality: 'Lokhandwala' });
    expect(ok).toMatchObject({ phone: '+919000081001', intent: 'buy', bhk: 2, budget: 1.8e7 * 100 });
    expect(leadRowSchema.parse({ name: 'Tenant Demo', phone: '9000081002', intent: 'Rental', bhk: '1RK' }).bhk).toBe(1);
    expect(leadRowSchema.safeParse({ name: 'Bad Phone', phone: '12345' }).success).toBe(false);
  });
});

describe('new lead schema', () => {
  const base = { name: 'Demo Person', phone: '90000 12345', source: 'walk_in', consent: true, requirement: { intent: 'buy' } } as const;
  it('needs consent', () => {
    expect(newLeadInput.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(newLeadInput.safeParse(base).success).toBe(true);
  });
  it('rejects an inverted budget', () => {
    const r = newLeadInput.safeParse({ ...base, requirement: { intent: 'buy', budgetMinPaise: 2e9, budgetMaxPaise: 1e9 } });
    expect(r.success).toBe(false);
  });
});
