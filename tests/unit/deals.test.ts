import { describe, expect, it } from 'vitest';
import {
  addItem, checklistProgress, counterParty, defaultChecklist, formatDealCode, offerGap, openOffer, parseDealCode, partiesFor,
  planOfferMove, toggleItem, type OfferLike,
} from '@/modules/deals/service';

const t0 = new Date('2026-12-01T10:00:00Z').getTime();
const o = (id: string, madeBy: OfferLike['madeBy'], amount: number, status: OfferLike['status'] = 'made', mins = 0, parent: string | null = null): OfferLike => ({
  id, parentOfferId: parent, madeBy, amountPaise: amount, status, createdAt: new Date(t0 + mins * 60_000),
});

describe('deal parties', () => {
  it('rentals are tenant and landlord, sales are buyer and seller', () => {
    expect(partiesFor('rental')).toEqual(['tenant', 'landlord']);
    expect(partiesFor('commercial_lease')).toEqual(['tenant', 'landlord']);
    expect(partiesFor('resale')).toEqual(['buyer', 'seller']);
    expect(partiesFor('new_project')).toEqual(['buyer', 'seller']);
    expect(counterParty('resale', 'buyer')).toBe('seller');
    expect(counterParty('rental', 'landlord')).toBe('tenant');
    expect(() => counterParty('rental', 'buyer')).toThrow();
  });
});

describe('document checklist', () => {
  it('has the right defaults per deal type', () => {
    expect(defaultChecklist('rental').map((i) => i.key)).toContain('police_verification');
    expect(defaultChecklist('resale').map((i) => i.key)).toContain('society_noc');
    expect(defaultChecklist('new_project').map((i) => i.key)).toContain('allotment_letter');
    expect(defaultChecklist('commercial_lease').map((i) => i.key)).toContain('term_sheet');
    expect(defaultChecklist('resale').every((i) => !i.done)).toBe(true);
  });
  it('toggles, adds with unique keys and reports progress', () => {
    let list = defaultChecklist('rental');
    list = toggleItem(list, 'tenant_kyc', true);
    expect(checklistProgress(list)).toEqual({ done: 1, total: 8, pct: 13 });
    list = addItem(list, 'Pet NOC');
    list = addItem(list, 'Pet  NOC ');
    expect(list.slice(-2).map((i) => i.key)).toEqual(['custom_pet_noc', 'custom_pet_noc_2']);
    expect(() => toggleItem(list, 'nope', true)).toThrow();
    expect(() => addItem(list, '   ')).toThrow();
    expect(checklistProgress([])).toEqual({ done: 0, total: 0, pct: 0 });
  });
});

describe('offer ladder', () => {
  it('makes a first offer, then the other side counters', () => {
    const first = planOfferMove('resale', [], { kind: 'make', by: 'buyer', amountPaise: 2_00_00_000_00 });
    expect(first).toEqual({ ok: true, updates: [], insert: { madeBy: 'buyer', amountPaise: 2_00_00_000_00, parentOfferId: null } });
    const ladder = [o('a', 'buyer', 2_00_00_000_00)];
    const c = planOfferMove('resale', ladder, { kind: 'counter', offerId: 'a', amountPaise: 2_20_00_000_00 });
    expect(c.ok && c.updates).toEqual([{ id: 'a', status: 'countered' }]);
    expect(c.ok && c.insert).toEqual({ madeBy: 'seller', amountPaise: 2_20_00_000_00, parentOfferId: 'a' });
  });
  it('allows one open offer at a time and refuses moves on old offers', () => {
    const ladder = [o('a', 'tenant', 80_000_00, 'countered'), o('b', 'landlord', 90_000_00, 'made', 5, 'a')];
    expect(planOfferMove('rental', ladder, { kind: 'make', by: 'tenant', amountPaise: 85_000_00 })).toMatchObject({ ok: false });
    expect(planOfferMove('rental', ladder, { kind: 'accept', offerId: 'a' })).toMatchObject({ ok: false, error: 'That offer is no longer open' });
    expect(planOfferMove('rental', ladder, { kind: 'counter', offerId: 'b', amountPaise: 90_000_00 })).toMatchObject({ ok: false });
    const acc = planOfferMove('rental', ladder, { kind: 'accept', offerId: 'b' });
    expect(acc).toEqual({ ok: true, updates: [{ id: 'b', status: 'accepted' }], acceptedAmountPaise: 90_000_00 });
  });
  it('rejects bad parties, zero amounts, closed deals and offers after acceptance', () => {
    expect(planOfferMove('rental', [], { kind: 'make', by: 'buyer', amountPaise: 1 })).toMatchObject({ ok: false });
    expect(planOfferMove('resale', [], { kind: 'make', by: 'buyer', amountPaise: 0 })).toMatchObject({ ok: false });
    expect(planOfferMove('resale', [], { kind: 'make', by: 'buyer', amountPaise: 5 }, 'won')).toMatchObject({ ok: false, error: 'This deal is closed' });
    expect(planOfferMove('resale', [o('a', 'buyer', 5, 'accepted')], { kind: 'make', by: 'seller', amountPaise: 6 })).toMatchObject({ ok: false });
    expect(planOfferMove('resale', [], { kind: 'reject', offerId: 'x' })).toMatchObject({ ok: false, error: 'Offer not found' });
  });
  it('withdraw and reject close the open offer', () => {
    const ladder = [o('a', 'buyer', 100)];
    expect(planOfferMove('resale', ladder, { kind: 'withdraw', offerId: 'a' })).toEqual({ ok: true, updates: [{ id: 'a', status: 'withdrawn' }] });
    expect(planOfferMove('resale', ladder, { kind: 'reject', offerId: 'a' })).toEqual({ ok: true, updates: [{ id: 'a', status: 'rejected' }] });
  });
  it('finds the open offer and the gap between the two sides', () => {
    const ladder = [o('a', 'buyer', 200, 'countered'), o('b', 'seller', 230, 'countered', 1, 'a'), o('c', 'buyer', 215, 'made', 2, 'b')];
    expect(openOffer(ladder)?.id).toBe('c');
    expect(offerGap('resale', ladder)).toBe(15);
    expect(offerGap('resale', [o('a', 'buyer', 1)])).toBeNull();
  });
});

describe('deal codes', () => {
  it('formats and parses', () => {
    expect(formatDealCode(2031)).toBe('D-2031');
    expect(parseDealCode('D-2031')).toBe(2031);
    expect(parseDealCode('L-2031')).toBeNull();
  });
});

describe('parseRupees', () => {
  it('reads Indian formats', async () => {
    const { parseRupees } = await import('@/modules/deals/service');
    expect(parseRupees('2,15,00,000')).toBe(2_15_00_000_00);
    expect(parseRupees('2.15 Cr')).toBe(2_15_00_000_00);
    expect(parseRupees('85 L')).toBe(85_00_000_00);
    expect(parseRupees('85k')).toBe(85_000_00);
    expect(parseRupees('₹ 90,000')).toBe(90_000_00);
    expect(parseRupees('Rs. 500')).toBe(500_00);
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('0')).toBeNull();
  });
});
