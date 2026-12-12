// M16 lane C: translations stay complete and the kiosk records consent in the language the visitor read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAV } from '@/components/app/nav-config';
import { NAV_ITEM_KEYS } from '@/i18n/nav-keys';
import { BHK_CHIPS, BUDGET_CHIPS, INTENT_CHIPS } from '@/modules/walkins/chips';
import { CHIP_LABELS, consentTextFor, fill, KIOSK_COPY } from '@/modules/walkins/kiosk-i18n';
import { WALKIN_CONSENT_TEXT, WALKIN_MARKETING_TEXT } from '@/modules/walkins/service';

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, p = ''): Record<string, string> =>
  Object.entries(t).reduce<Record<string, string>>((o, [k, v]) => (typeof v === 'string' ? { ...o, [p + k]: v } : { ...o, ...flat(v, `${p}${k}.`) }), {});
const load = (l: string) => flat(JSON.parse(readFileSync(`messages/${l}.json`, 'utf8')) as Tree);
const DASHES = /[–—]/;

describe('message catalogues', () => {
  const en = load('en');
  for (const l of ['hi', 'mr']) {
    it(`${l} has every English key and nothing extra`, () => {
      const other = load(l);
      expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    });
    it(`${l} keeps every placeholder and has no em or en dashes`, () => {
      const other = load(l);
      for (const [k, v] of Object.entries(en)) {
        const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
        expect(slots(other[k]!), k).toEqual(slots(v));
        expect(DASHES.test(other[k]!), k).toBe(false);
      }
    });
  }
  it('every nav item has a message key', () => {
    const en = load('en');
    for (const g of NAV) {
      expect(en[`nav.groups.${g.id}`], g.id).toBeTruthy();
      for (const i of g.items) expect(en[`nav.${NAV_ITEM_KEYS[i.href]}`], i.href).toBeTruthy();
    }
  });
});

describe('kiosk copy', () => {
  it('has the same keys and placeholders in all three languages', () => {
    const keys = Object.keys(KIOSK_COPY.en).sort();
    for (const l of ['hi', 'mr'] as const) {
      expect(Object.keys(KIOSK_COPY[l]).sort()).toEqual(keys);
      for (const k of keys as (keyof typeof KIOSK_COPY.en)[]) {
        expect((KIOSK_COPY[l][k].match(/\{\w+\}/g) ?? []).sort(), `${l}.${k}`).toEqual((KIOSK_COPY.en[k].match(/\{\w+\}/g) ?? []).sort());
        expect(DASHES.test(KIOSK_COPY[l][k]), `${l}.${k}`).toBe(false);
      }
    }
  });
  it('labels every chip in Hindi and Marathi', () => {
    const ids = [...INTENT_CHIPS, ...BHK_CHIPS, ...BUDGET_CHIPS.sale, ...BUDGET_CHIPS.rent].map((c) => c.id);
    for (const l of ['hi', 'mr'] as const) for (const id of ids) expect(CHIP_LABELS[l][id], `${l}.${id}`).toBeTruthy();
  });
  it('records the consent notice in the language shown', () => {
    expect(consentTextFor('en', false)).toBe(WALKIN_CONSENT_TEXT);
    expect(consentTextFor('en', true)).toBe(`${WALKIN_CONSENT_TEXT} ${WALKIN_MARKETING_TEXT}`);
    expect(consentTextFor('hi', false)).toBe(KIOSK_COPY.hi.consent);
    expect(consentTextFor('mr', true)).toContain('STOP');
  });
  it('fills slots', () => {
    expect(fill(KIOSK_COPY.hi.thanks, { name: 'Riya' })).toBe('धन्यवाद, Riya।');
  });
});
