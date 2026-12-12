// Walk-ins, pure parts: chip to requirement mapping, labels, re-visit detection, kiosk tokens and the kiosk role.
import { describe, expect, it } from 'vitest';
import { budgetKindFor, chipsToRequirement, requirementLabel } from '@/modules/walkins/chips';
import {
  KIOSK_PERMISSIONS, KIOSK_SCOPE, branchFromScopes, generateKioskToken, generatePairingCode, hashPairingCode, isKioskScopes, kioskCan,
  kioskScopes, normalisePairingCode, parseKioskToken, verifyKioskSecret,
} from '@/modules/walkins/kiosk-token';
import { parseApiKey } from '@/modules/api-keys/service';
import { detectRevisit, thankYouText, waitMinutes, walkInStatus } from '@/modules/walkins/service';

const LAKH = 100_000 * 100;
const CRORE = 100 * LAKH;
const AREA_A = '01a267a6-cd6b-72b9-9737-8dcf1eed9571';
const AREA_B = '01a267a6-cd6b-72b9-9737-8dcf1eed9572';
const AREA_C = '01a267a6-cd6b-72b9-9737-8dcf1eed9573';
const names: Record<string, string> = { [AREA_A]: 'Lokhandwala', [AREA_B]: 'Versova', [AREA_C]: 'Juhu' };

describe('chipsToRequirement', () => {
  it('maps 2 BHK rent under 1L in Lokhandwala', () => {
    const r = chipsToRequirement({ intent: 'rent', bhk: ['2'], budget: 'r2', areas: [AREA_A] });
    expect(r).toEqual({
      intent: 'rent', segment: 'residential', propertyTypes: [], bhkMin: 2, bhkMax: 2,
      budgetMinPaise: null, budgetMaxPaise: null, rentMaxPaise: LAKH, microMarketIds: [AREA_A],
    });
  });

  it('spans several BHK chips and keeps sale budgets as a band', () => {
    const r = chipsToRequirement({ intent: 'buy', bhk: ['3', '2'], budget: 's3', areas: [] });
    expect([r.bhkMin, r.bhkMax]).toEqual([2, 3]);
    expect([r.budgetMinPaise, r.budgetMaxPaise, r.rentMaxPaise]).toEqual([2 * CRORE, 4 * CRORE, null]);
  });

  it('treats 1 RK as 0 and 4+ as up to 6', () => {
    const r = chipsToRequirement({ intent: 'buy', bhk: ['1rk', '4+'] });
    expect([r.bhkMin, r.bhkMax]).toEqual([0, 6]);
  });

  it('open ended budgets leave the max empty', () => {
    expect(chipsToRequirement({ intent: 'buy', budget: 's4' }).budgetMaxPaise).toBeNull();
    expect(chipsToRequirement({ intent: 'buy', budget: 's4' }).budgetMinPaise).toBe(4 * CRORE);
    expect(chipsToRequirement({ intent: 'rent', budget: 'r1' }).rentMaxPaise).toBe(50_000 * 100);
  });

  it('commercial becomes a commercial lease for offices, shops and showrooms, with no BHK', () => {
    const r = chipsToRequirement({ intent: 'commercial', bhk: ['2'], budget: 'r3' });
    expect(r.intent).toBe('lease');
    expect(r.segment).toBe('commercial');
    expect(r.propertyTypes).toEqual(['office', 'shop', 'showroom']);
    expect(r.bhkMin).toBeNull();
    expect(r.rentMaxPaise).toBe(2 * LAKH);
  });

  it('owners get no budget or BHK, and chips that do not fit the intent are ignored', () => {
    const r = chipsToRequirement({ intent: 'sell', bhk: ['2'], budget: 's1', areas: [AREA_B] });
    expect(r).toMatchObject({ intent: 'sell', bhkMin: null, budgetMaxPaise: null, rentMaxPaise: null, microMarketIds: [AREA_B] });
    expect(budgetKindFor('let_out')).toBeNull();
    // A rent budget chip on a buy intent does not leak into the sale budget.
    expect(chipsToRequirement({ intent: 'buy', budget: 'r2' }).budgetMaxPaise).toBeNull();
  });

  it('dedupes areas and rejects unknown chips', () => {
    expect(chipsToRequirement({ intent: 'rent', areas: [AREA_A, AREA_A] }).microMarketIds).toEqual([AREA_A]);
    expect(() => chipsToRequirement({ intent: 'rent', bhk: ['9' as '1'] })).toThrow();
    expect(() => chipsToRequirement({ intent: 'lease' as 'rent' })).toThrow();
  });
});

describe('requirementLabel', () => {
  const name = (id: string) => names[id];
  it('reads like the agent toast', () => {
    expect(requirementLabel({ intent: 'rent', bhk: ['2'], areas: [AREA_A] }, name)).toBe('2 BHK rent Lokhandwala');
    expect(requirementLabel({ intent: 'buy', bhk: ['2', '3'], areas: [AREA_B, AREA_C] }, name)).toBe('2 or 3 BHK buy Versova, Juhu');
    expect(requirementLabel({ intent: 'buy', bhk: ['1rk', '4+'] }, name)).toBe('1RK or 4+ BHK buy');
    expect(requirementLabel({ intent: 'commercial', areas: [AREA_A, AREA_B, AREA_C] }, name)).toBe('Commercial lease Lokhandwala, Versova +1');
    expect(requirementLabel({ intent: 'sell' }, name)).toBe('Selling');
  });
});

describe('detectRevisit', () => {
  const now = new Date('2026-12-12T10:00:00Z');
  const prior = [
    { phone: '+919000012345', checkedInAt: new Date('2026-11-02T06:00:00Z') },
    { phone: '+919000012345', checkedInAt: new Date('2026-12-01T06:00:00Z') },
    { phone: '+919000099999', checkedInAt: new Date('2026-12-05T06:00:00Z') },
  ];

  it('counts earlier walk-ins for the same last 10 digits, whatever the formatting', () => {
    const r = detectRevisit('090000 12345', prior, { now });
    expect(r).toEqual({ isRevisit: true, previousVisits: 2, lastVisitAt: new Date('2026-12-01T06:00:00Z'), knownContact: false });
  });

  it('a new phone is a first visit unless the contact is already known', () => {
    expect(detectRevisit('+91 90000 55555', prior, { now }).isRevisit).toBe(false);
    expect(detectRevisit('+91 90000 55555', prior, { now, knownContact: true })).toMatchObject({ isRevisit: true, previousVisits: 0, knownContact: true });
  });

  it('a double tap within the grace window is not a second visit', () => {
    const justNow = [{ phone: '+919000077777', checkedInAt: new Date(now.getTime() - 60_000) }];
    expect(detectRevisit('9000077777', justNow, { now }).isRevisit).toBe(false);
    expect(detectRevisit('9000077777', justNow, { now, graceMs: 0 }).previousVisits).toBe(1);
  });

  it('an invalid phone never matches', () => {
    expect(detectRevisit('12', prior, { now }).previousVisits).toBe(0);
  });
});

describe('kiosk token auth', () => {
  it('generates kio_ tokens that parse and verify, and never pass as API keys', () => {
    const t = generateKioskToken();
    expect(t.token).toMatch(/^kio_[A-Za-z0-9]{10}_[A-Za-z0-9]{32}$/);
    const p = parseKioskToken(t.token)!;
    expect(p.prefix).toBe(t.prefix);
    expect(verifyKioskSecret(p.secret, t.hash)).toBe(true);
    expect(verifyKioskSecret(p.secret.replace(/.$/, p.secret.endsWith('a') ? 'b' : 'a'), t.hash)).toBe(false);
    expect(parseApiKey(t.token)).toBeNull();
    expect(parseKioskToken(`pos_${t.prefix}_${p.secret}`)).toBeNull();
    expect(parseKioskToken('')).toBeNull();
    expect(generateKioskToken().token).not.toBe(t.token);
  });

  it('marks kiosk scopes and pins the branch', () => {
    const b = '01a267a6-cd6b-72b9-9737-8dcf1eed9572';
    expect(kioskScopes(b)).toEqual([KIOSK_SCOPE, `kiosk:branch:${b}`]);
    expect(branchFromScopes(kioskScopes(b))).toBe(b);
    expect(branchFromScopes(kioskScopes(null))).toBeNull();
    expect(isKioskScopes(['leads:write'])).toBe(false);
    expect(isKioskScopes(kioskScopes(null))).toBe(true);
  });

  it('the kiosk role can create walk-ins and nothing else', () => {
    expect(kioskCan('walk_ins', 'create')).toBe(true);
    for (const [m, a] of [['walk_ins', 'view'], ['walk_ins', 'edit'], ['leads', 'create'], ['leads', 'view'], ['contacts', 'view'], ['settings', 'edit']] as const) {
      expect(kioskCan(m, a)).toBe(false);
    }
    expect(Object.keys(KIOSK_PERMISSIONS)).toEqual(['walk_ins']);
    expect(Object.keys(KIOSK_PERMISSIONS.walk_ins!)).toEqual(['create']);
  });

  it('pairing codes are 8 readable characters and normalise loosely', () => {
    const c = generatePairingCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalisePairingCode(c.toLowerCase().replace('-', ' '))).toBe(c.replace('-', ''));
    expect(hashPairingCode(c)).toBe(hashPairingCode(c.toLowerCase()));
    expect(normalisePairingCode('ABC')).toBeNull();
    expect(normalisePairingCode('O0O0-I1I1')).toBeNull();
  });
});

describe('visitor log helpers and the thank-you text', () => {
  it('derives the status and wait time', () => {
    expect(walkInStatus({ attendedAt: null, leftAt: null })).toBe('waiting');
    expect(walkInStatus({ attendedAt: '2026-12-12T10:00:00Z', leftAt: null })).toBe('with_agent');
    expect(walkInStatus({ attendedAt: null, leftAt: '2026-12-12T10:00:00Z' })).toBe('left');
    expect(waitMinutes({ checkedInAt: '2026-12-12T10:00:00Z', attendedAt: '2026-12-12T10:07:20Z' })).toBe(7);
    expect(waitMinutes({ checkedInAt: '2026-12-12T10:00:00Z', attendedAt: null }, new Date('2026-12-12T10:03:00Z'))).toBe(3);
  });

  it('lists up to three matches with links and names the agent, without em dashes', () => {
    const items = [
      { code: 'PP-R-1001', title: '2 BHK in Lokhandwala', priceLabel: '₹85K/month', url: 'https://x/a' },
      { code: 'PP-R-1002', title: '2 BHK in Versova', priceLabel: '₹90K/month', url: 'https://x/b' },
    ];
    const t = thankYouText('Pranjal Properties', 'Rahul', items, 'Asha Testagent');
    expect(t).toContain('Hi Rahul, thank you for visiting Pranjal Properties today.');
    expect(t).toContain('1. 2 BHK in Lokhandwala, ₹85K/month\nhttps://x/a');
    expect(t).toContain('Asha Testagent will help you from here.');
    expect(t).not.toContain(String.fromCharCode(0x2014));
    expect(thankYouText('Pranjal Properties', 'Rahul', [], null)).toBe('Hi Rahul, thank you for visiting Pranjal Properties today. Our team will call you shortly.');
  });
});
