import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import hi from '../../messages/hi.json';
import mr from '../../messages/mr.json';

function keys(o: unknown, prefix = ''): string[] {
  if (!o || typeof o !== 'object') return [prefix];
  return Object.entries(o as Record<string, unknown>)
    .filter(([k]) => k !== '_meta')
    .flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('message files', () => {
  it('hi and mr have exactly the en keys', () => {
    const base = keys(en).sort();
    expect(keys(hi).sort()).toEqual(base);
    expect(keys(mr).sort()).toEqual(base);
  });
  it('contain no em or en dashes', () => {
    for (const m of [en, hi, mr]) expect(JSON.stringify(m)).not.toMatch(/[–—]/);
  });
});
