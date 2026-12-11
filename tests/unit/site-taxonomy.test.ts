// Public search (lane S1): landing slug parsing, H1 formula, query-string filters and the index policy.
import { describe, expect, it } from 'vitest';
import {
  applySearchParams, emptyState, hasQueryFilters, headingFor, parseSegments, pathFor, queryFor, robotsFor,
  type Locality, type Purpose,
} from '@/modules/site/taxonomy';

const LOCS: Locality[] = [
  { slug: 'andheri-west', name: 'Andheri West', parentName: null, parentSlug: null },
  { slug: 'lokhandwala', name: 'Lokhandwala', parentName: 'Andheri West', parentSlug: 'andheri-west' },
  { slug: 'oshiwara', name: 'Oshiwara', parentName: 'Andheri West', parentSlug: 'andheri-west' },
  { slug: 'veera-desai-road', name: 'Veera Desai Road', parentName: 'Andheri West', parentSlug: 'andheri-west' },
  { slug: 'juhu', name: 'Juhu', parentName: null, parentSlug: null },
];
const MAP = new Map(LOCS.map((l) => [l.slug, l]));
const parse = (p: Purpose, path: string) => parseSegments(p, path ? path.split('/') : [], MAP);

describe('parseSegments', () => {
  it('parses the purpose root', () => {
    const r = parse('rent', '');
    expect(r.ok && r.state.locality).toBe(null);
    expect(r.ok && r.redirect).toBe(false);
  });

  it('parses locality, BHK + type, and feature', () => {
    const r = parse('rent', 'oshiwara/2-bhk-flats/furnished');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toMatchObject({ locality: 'oshiwara', bhk: 2, type: 'flats', feature: 'furnished' });
    expect(r.canonicalPath).toBe('/rent/oshiwara/2-bhk-flats/furnished');
    expect(r.redirect).toBe(false);
  });

  it('flags non-canonical order or case for a redirect', () => {
    const r = parse('rent', '2-bhk-flats/Lokhandwala');
    expect(r.ok && r.redirect).toBe(true);
    expect(r.ok && r.canonicalPath).toBe('/rent/lokhandwala/2-bhk-flats');
  });

  it('parses commercial lease and sale modes with commercial types only', () => {
    const r = parse('commercial', 'lease/veera-desai-road/offices');
    expect(r.ok && r.state).toMatchObject({ commercialMode: 'lease', locality: 'veera-desai-road', type: 'offices' });
    expect(parse('commercial', 'lokhandwala/flats').ok).toBe(false);
    expect(parse('rent', 'lokhandwala/offices').ok).toBe(false);
  });

  it('accepts budgets only for their purpose and only with a locality', () => {
    expect(parse('rent', 'lokhandwala/under-1-lakh').ok).toBe(true);
    expect(parse('buy', 'lokhandwala/under-2-crore').ok).toBe(true);
    expect(parse('rent', 'lokhandwala/under-2-crore').ok).toBe(false);
    expect(parse('rent', 'under-1-lakh').ok).toBe(false);
    expect(parse('rent', 'furnished').ok).toBe(false);
  });

  it('rejects unknown slugs, too many segments and duplicates', () => {
    expect(parse('rent', 'atlantis').ok).toBe(false);
    expect(parse('rent', 'lokhandwala/flats/furnished/extra').ok).toBe(false);
    expect(parse('rent', 'lokhandwala/oshiwara').ok).toBe(false);
    expect(parse('new-projects', 'lokhandwala/flats').ok).toBe(false);
    expect(parse('rent', 'lokhandwala/2-bhk-offices').ok).toBe(false);
  });

  it('rejects features that do not apply to the purpose', () => {
    expect(parse('rent', 'lokhandwala/pet-friendly').ok).toBe(true);
    expect(parse('buy', 'lokhandwala/pet-friendly').ok).toBe(false);
  });
});

describe('headingFor (H1 formula)', () => {
  const h = (p: Purpose, path: string) => {
    const r = parse(p, path);
    if (!r.ok) throw new Error(`bad path ${path}`);
    return headingFor(r.state, MAP);
  };
  it('builds BHK, type, purpose and place with the parent area', () => {
    expect(h('rent', 'lokhandwala/2-bhk-flats')).toBe('2 BHK Flats for Rent in Lokhandwala, Andheri West');
  });
  it('defaults to Andheri West and handles roots', () => {
    expect(h('rent', '')).toBe('Flats for Rent in Andheri West');
    expect(h('buy', 'juhu')).toBe('Flats for Sale in Juhu');
    expect(h('new-projects', '')).toBe('New Project Homes in Andheri West');
  });
  it('uses "on" for commercial roads and the lease or sale mode', () => {
    expect(h('commercial', 'lease/veera-desai-road/offices')).toBe('Office Space for Lease on Veera Desai Road');
    expect(h('commercial', '')).toBe('Commercial Property for Lease and Sale in Andheri West');
  });
  it('adds features and budgets', () => {
    expect(h('rent', 'oshiwara/2-bhk-flats/furnished')).toBe('Furnished 2 BHK Flats for Rent in Oshiwara, Andheri West');
    expect(h('rent', 'oshiwara/with-parking')).toBe('Flats with Parking for Rent in Oshiwara, Andheri West');
    expect(h('buy', 'lokhandwala/under-2-crore')).toBe('Flats for Sale in Lokhandwala, Andheri West under ₹2 Cr');
  });
  it('never contains an em or en dash', () => {
    for (const p of ['lokhandwala/2-bhk-flats/furnished', 'juhu/under-1-lakh', '']) expect(h('rent', p)).not.toMatch(/[–—]/);
  });
});

describe('query-string filters', () => {
  const base = emptyState('rent');
  it('reads rupees as paise, clamps page and ignores junk', () => {
    const s = applySearchParams(base, { min: '50000', max: '150000', page: '3', sort: 'price_asc', view: 'map', carpet_min: 'abc' });
    expect(s).toMatchObject({ minPricePaise: 5_000_000, maxPricePaise: 15_000_000, page: 3, sort: 'price_asc', view: 'map', minCarpet: null });
    expect(applySearchParams(base, { page: '9999' }).page).toBe(1);
    expect(applySearchParams(base, { sort: 'drop table' }).sort).toBe('newest');
    expect(applySearchParams(base, { furnishing: 'gold_plated' }).furnishing).toBe(null);
  });
  it('applies query BHK only when the path has no type, and round-trips it', () => {
    const s = applySearchParams(base, { bhk: '2', page: '2' });
    expect(s.bhk).toBe(2);
    expect(queryFor(s)).toBe('?bhk=2&page=2');
    const typed = parse('rent', 'lokhandwala/3-bhk-flats');
    if (!typed.ok) throw new Error('parse');
    expect(applySearchParams(typed.state, { bhk: '1' }).bhk).toBe(3);
  });
  it('builds query strings without defaults', () => {
    expect(queryFor(base)).toBe('');
    expect(queryFor(base, { page: 2 })).toBe('?page=2');
  });
});

describe('robots policy', () => {
  it('indexes clean curated paths with 3 or more results only', () => {
    const s = emptyState('rent');
    expect(robotsFor(s, 3)).toEqual({ index: true, follow: true });
    expect(robotsFor(s, 2).index).toBe(false);
    expect(robotsFor(applySearchParams(s, { sort: 'price_desc' }), 50).index).toBe(false);
    expect(robotsFor(applySearchParams(s, { page: '2' }), 50).index).toBe(true);
  });
  it('treats only non-default query filters as filters', () => {
    expect(hasQueryFilters(emptyState('buy'))).toBe(false);
    expect(hasQueryFilters(applySearchParams(emptyState('buy'), { max: '20000000' }))).toBe(true);
  });
  it('pathFor never includes query filters', () => {
    expect(pathFor({ ...applySearchParams(emptyState('rent'), { bhk: '2' }), locality: 'juhu' })).toBe('/rent/juhu');
  });
});
