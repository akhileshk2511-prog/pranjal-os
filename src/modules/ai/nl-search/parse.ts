// Deterministic plain-language parser. It is the offline answer for the LLM (mock mode) and the fallback when a live
// answer fails validation, so search keeps working without a network. Pure: safe on the client and in tests.
import { formatINRCompact } from '@/lib/format';
import { emptyNlQuery, type NlChip, type NlQuery } from './schema';

export interface AreaRef {
  id: string;
  name: string;
  slug: string;
}

const LAKH = 1_00_000;
const CRORE = 1_00_00_000;

const AREA_ALIASES: Record<string, string> = {
  lokhandwala: 'lokhandwala',
  'four bungalows': 'four-bungalows',
  '4 bungalows': 'four-bungalows',
  'seven bungalows': 'seven-bungalows',
  '7 bungalows': 'seven-bungalows',
  'dn nagar': 'dn-nagar',
  'd n nagar': 'dn-nagar',
  'andheri w': 'andheri-west',
  andheri: 'andheri-west',
  goregaon: 'goregaon-west',
  jogeshwari: 'jogeshwari-west',
  kandivali: 'kandivali-west',
  santacruz: 'santacruz-west',
  vdr: 'veera-desai-road',
};

function unitMultiplier(unit: string | undefined): number {
  if (!unit) return 1;
  if (unit.startsWith('c')) return CRORE;
  if (unit.startsWith('l')) return LAKH;
  if (unit.startsWith('k') || unit === 'thousand') return 1000;
  return 1;
}

// A money amount: never a count of days, floors or square feet.
const NUM = String.raw`(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lac|l|k|thousand)?\b(?!\s*(?:days?|weeks?|months?|years?|sq|sqft|floors?|bhk))`;

function toRupees(n: string, unit: string | undefined, fallbackUnit?: string): number {
  return Math.round(Number(n) * unitMultiplier(unit ?? fallbackUnit));
}

/** Strips punctuation and folds case and dots ("D.N. Nagar" to "dn nagar"). */
export function normaliseText(s: string): string {
  return s
    .toLowerCase()
    .replace(/(?<!\d)\.|\.(?!\d)/g, '')
    .replace(/[^a-z0-9₹.\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchAreas(text: string, areas: AreaRef[]): { names: string[]; rest: string } {
  let rest = ` ${text} `;
  const found = new Set<string>();
  // Longest names first so "andheri west" wins over "andheri".
  const candidates: { phrase: string; slug: string }[] = [
    ...areas.map((a) => ({ phrase: normaliseText(a.name), slug: a.slug })),
    ...Object.entries(AREA_ALIASES).map(([phrase, slug]) => ({ phrase, slug })),
  ].sort((a, b) => b.phrase.length - a.phrase.length);
  for (const c of candidates) {
    const re = new RegExp(`\\s${c.phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s`);
    if (re.test(rest)) {
      const area = areas.find((a) => a.slug === c.slug);
      if (area) found.add(area.name);
      rest = rest.replace(re, ' ');
    }
  }
  return { names: [...found], rest: rest.trim() };
}

/** Turns "2 bhk on rent in lokhandwala under 80k, furnished" into an NlQuery. */
export function parseNlQuery(input: string, areas: AreaRef[] = []): NlQuery {
  const text = normaliseText(input);
  const leadWords = /\b(leads?|enquir(y|ies)|clients?|prospects?|buyers?|tenants?|customers?)\b/;
  const q = emptyNlQuery(leadWords.test(text) ? 'leads' : 'listings');
  let rest = text;
  const take = (re: RegExp) => {
    rest = rest.replace(re, ' ');
  };

  // Areas first, so their words do not leak into keywords.
  const a = matchAreas(rest, areas);
  q.areas = a.names;
  rest = a.rest;

  // BHK: "2 bhk", "2bhk", "2 and 3 bhk", "2/3 bhk", "4+ bhk", "studio".
  const bhkRe = /\b(\d)(?:\s*(?:\/|,|or|and|to|-)\s*(\d))?\s*\+?\s*(?:bhk|bed(room)?s?|bed)\b/g;
  for (const m of rest.matchAll(bhkRe)) {
    const lo = Number(m[1]);
    const hi = m[2] ? Number(m[2]) : lo;
    for (let b = Math.min(lo, hi); b <= Math.max(lo, hi); b++) if (b >= 1) q.bhk.push(Math.min(b, 4));
  }
  q.bhk = [...new Set(q.bhk)].sort();
  take(bhkRe);
  if (/\b(1\s*rk|studio)\b/.test(rest)) {
    q.propertyTypes.push('studio');
    take(/\b(1\s*rk|studio)\b/g);
  }

  // Deal type.
  const rentish = /\b(rent|rental|on rent|to let|lease|leave and licen[cs]e|per month|pm|monthly|tenant|tenants)\b/.test(rest);
  if (q.target === 'listings') {
    if (/\bpre[\s-]?leased\b/.test(rest)) q.listingTypes.push('pre_leased');
    else if (/\b(new project|under construction|new launch|launch)\b/.test(rest)) q.listingTypes.push('new_project');
    else if (/\b(commercial lease|office on lease|lease)\b/.test(rest) && /\b(office|shop|showroom|warehouse|commercial)\b/.test(rest)) q.listingTypes.push('lease');
    else if (rentish) q.listingTypes.push('rent');
    else if (/\b(buy|sale|resale|purchase|for sale|ownership)\b/.test(rest)) q.listingTypes.push('resale');
  } else {
    if (rentish) q.intent.push('rent');
    if (/\b(buy|buyers?|purchase|resale)\b/.test(rest)) q.intent.push('buy');
    if (/\binvest(ors?|ment)?\b/.test(rest)) q.intent.push('invest');
    if (/\b(sell|sellers?)\b/.test(rest)) q.intent.push('sell');
  }
  take(/\b(pre[\s-]?leased|new projects?|under construction|new launch|launch|on rent|for rent|rental|rent|to let|lease|leave and licen[cs]e|for sale|resale|sale|buy|buyers?|purchase|invest(ors?|ment)?|sell(ers?)?|ownership)\b/g);

  // Property type.
  const types: [RegExp, NlQuery['propertyTypes'][number]][] = [
    [/\b(flats?|apartments?|homes?)\b/, 'apartment'],
    [/\bpenthouses?\b/, 'penthouse'],
    [/\bvillas?|bungalows?\b/, 'villa'],
    [/\b(offices?|office space)\b/, 'office'],
    [/\bshops?\b/, 'shop'],
    [/\bshowrooms?\b/, 'showroom'],
    [/\bwarehouses?|godowns?\b/, 'warehouse'],
  ];
  for (const [re, t] of types) if (re.test(rest) && !q.propertyTypes.includes(t)) q.propertyTypes.push(t);
  take(/\b(flats?|apartments?|homes?|penthouses?|villas?|bungalows?|offices?|office space|shops?|showrooms?|warehouses?|godowns?)\b/g);

  // Furnishing.
  if (/\bsemi[\s-]?furnished\b/.test(rest)) q.furnishing.push('semi_furnished');
  else if (/\b(fully[\s-]?furnished|furnished)\b/.test(rest)) q.furnishing.push('fully_furnished');
  if (/\bunfurnished\b/.test(rest)) q.furnishing.push('unfurnished');
  take(/\b(semi[\s-]?furnished|fully[\s-]?furnished|furnished|unfurnished)\b/g);

  // Money. Ranges first, then single bounds.
  const between = new RegExp(String.raw`\b(?:between|from)?\s*₹?\s*${NUM}\s*(?:and|to|-)\s*₹?\s*${NUM}`);
  const mb = between.exec(rest);
  if (mb) {
    q.minRupees = toRupees(mb[1]!, mb[2], mb[4]);
    q.maxRupees = toRupees(mb[3]!, mb[4]);
    rest = rest.replace(mb[0], ' ');
  }
  const upper = new RegExp(String.raw`\b(?:under|below|less than|upto|up to|max(?:imum)?|within|budget(?: of| is)?|not more than|cheaper than)\s*₹?\s*${NUM}`);
  const lower = new RegExp(String.raw`\b(?:above|over|more than|min(?:imum)?|at least|starting|from)\s*₹?\s*${NUM}`);
  const around = new RegExp(String.raw`\b(?:around|about|approx(?:imately)?|near)\s*₹?\s*${NUM}`);
  const mu = upper.exec(rest);
  if (mu) {
    q.maxRupees = toRupees(mu[1]!, mu[2]);
    rest = rest.replace(mu[0], ' ');
  }
  const ml = lower.exec(rest);
  if (ml) {
    q.minRupees = toRupees(ml[1]!, ml[2]);
    rest = rest.replace(ml[0], ' ');
  }
  const ma = around.exec(rest);
  if (ma) {
    const v = toRupees(ma[1]!, ma[2]);
    q.minRupees = Math.round(v * 0.9);
    q.maxRupees = Math.round(v * 1.1);
    rest = rest.replace(ma[0], ' ');
  }
  if (q.minRupees == null && q.maxRupees == null) {
    // A bare amount with a unit ("1.5 cr flat") is read as a ceiling.
    const bare = new RegExp(String.raw`₹?\s*(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lac|l|k|thousand)\b`).exec(rest);
    if (bare) {
      q.maxRupees = toRupees(bare[1]!, bare[2]);
      rest = rest.replace(bare[0], ' ');
    }
  }

  // Lead-only words.
  if (q.target === 'leads') {
    for (const t of ['hot', 'warm', 'cold'] as const) if (new RegExp(`\\b${t}\\b`).test(rest)) q.temperature.push(t);
    if (/\b(new|fresh)\b/.test(rest)) q.leadStatus.push('new');
    if (/\b(open|active|live)\b/.test(rest)) q.leadStatus.push('open');
    if (/\b(won|closed|converted)\b/.test(rest)) q.leadStatus.push('won');
    if (/\blost\b/.test(rest)) q.leadStatus.push('lost');
    if (/\b(dormant|inactive)\b/.test(rest)) q.leadStatus.push('dormant');
    if (/\b(my|mine|assigned to me)\b/.test(rest)) q.mine = true;
    const quiet = /\b(?:no (?:activity|contact|follow[\s-]?up|touch)|not contacted|quiet|untouched)(?:\s+(?:for|in|since))?\s*(\d+)?\s*(days?|weeks?)?/.exec(rest);
    if (quiet) q.quietForDays = quiet[1] ? Number(quiet[1]) * (quiet[2]?.startsWith('week') ? 7 : 1) : 7;
    if (/\btoday\b/.test(rest)) q.createdWithinDays = 1;
    else if (/\b(this week|last week|past week|last 7 days)\b/.test(rest)) q.createdWithinDays = 7;
    else if (/\b(this month|last month|last 30 days|past month)\b/.test(rest)) q.createdWithinDays = 30;
    else {
      const lastN = /\b(?:last|past)\s+(\d+)\s*(days?|weeks?)\b/.exec(rest);
      if (lastN && !quiet) q.createdWithinDays = Number(lastN[1]) * (lastN[2]!.startsWith('week') ? 7 : 1);
    }
    take(/\b(hot|warm|cold|new|fresh|open|active|live|won|closed|converted|lost|dormant|inactive|my|mine|assigned to me|today|this week|last week|past week|this month|last month|past month|no activity|no contact|not contacted|quiet|untouched|for|since|last|past|\d+\s*(days?|weeks?))\b/g);
  }

  // Whatever is left, minus filler, is a keyword (a building or a person's name).
  const filler = new Set([
    'show', 'me', 'find', 'list', 'all', 'any', 'get', 'search', 'for', 'in', 'at', 'near', 'with', 'and', 'or', 'the', 'a', 'an', 'of', 'to', 'on',
    'leads', 'lead', 'enquiries', 'enquiry', 'clients', 'client', 'prospects', 'prospect', 'customers', 'customer', 'listings', 'listing', 'properties',
    'property', 'units', 'unit', 'available', 'who', 'want', 'wants', 'looking', 'needs', 'need', 'budget', 'mumbai', 'west', 'east', 'please', 'that',
    'are', 'is', 'which', 'have', 'has', 'than', 'per', 'month', 'pm', 'rs', '₹', 'bhk', 'west', 'also', 'from', 'some', 'good', 'nice', 'within',
    'commercial', 'residential', 'tenants', 'tenant', 'buyers', 'buyer', 'days', 'day',
  ]);
  const words = rest.split(/\s+/).filter((w) => w && !filler.has(w) && !/^\d+$/.test(w) && w.length > 1);
  q.keywords = words.length ? words.join(' ').slice(0, 80) : null;
  return q;
}

/** Chips that say in plain words what the search understood. */
export function describeNlQuery(q: NlQuery): NlChip[] {
  const chips: NlChip[] = [];
  const typeLabel: Record<string, string> = { rent: 'For rent', resale: 'For sale', lease: 'Commercial lease', new_project: 'New projects', pre_leased: 'Pre-leased' };
  for (const t of q.listingTypes) chips.push({ key: `type:${t}`, label: typeLabel[t] ?? t });
  if (q.bhk.length) chips.push({ key: 'bhk', label: `${q.bhk.map((b) => (b === 4 ? '4+' : String(b))).join(', ')} BHK` });
  for (const t of q.propertyTypes) chips.push({ key: `pt:${t}`, label: t === 'apartment' ? 'Flats' : t.charAt(0).toUpperCase() + t.slice(1).replace('_', ' ') });
  for (const f of q.furnishing) chips.push({ key: `fur:${f}`, label: f === 'semi_furnished' ? 'Semi-furnished' : f === 'fully_furnished' ? 'Furnished' : 'Unfurnished' });
  const monthly = q.listingTypes.includes('rent') || q.listingTypes.includes('lease') || q.intent.includes('rent');
  const fmt = (r: number) => `${formatINRCompact(r * 100)}${monthly ? '/month' : ''}`;
  if (q.minRupees != null && q.maxRupees != null) chips.push({ key: 'price', label: `${fmt(q.minRupees)} to ${fmt(q.maxRupees)}` });
  else if (q.maxRupees != null) chips.push({ key: 'price', label: `Up to ${fmt(q.maxRupees)}` });
  else if (q.minRupees != null) chips.push({ key: 'price', label: `From ${fmt(q.minRupees)}` });
  for (const a of q.areas) chips.push({ key: `area:${a}`, label: a });
  for (const t of q.temperature) chips.push({ key: `temp:${t}`, label: t.charAt(0).toUpperCase() + t.slice(1) });
  for (const s of q.leadStatus) chips.push({ key: `status:${s}`, label: `Status ${s}` });
  const intentLabel: Record<string, string> = { buy: 'Want to buy', rent: 'Want to rent', lease: 'Want to lease', invest: 'Investors', sell: 'Want to sell', let_out: 'Want to let out' };
  for (const i of q.intent) chips.push({ key: `intent:${i}`, label: intentLabel[i] ?? i });
  if (q.mine) chips.push({ key: 'mine', label: 'Mine only' });
  if (q.createdWithinDays) chips.push({ key: 'created', label: q.createdWithinDays === 1 ? 'Came in today' : `Came in the last ${q.createdWithinDays} days` });
  if (q.quietForDays) chips.push({ key: 'quiet', label: `No activity for ${q.quietForDays}+ days` });
  if (q.keywords) chips.push({ key: 'q', label: `Text: "${q.keywords}"` });
  return chips;
}
