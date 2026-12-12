// Deterministic plain-language report parser. Offline answer for the LLM and the fallback when a live answer does not
// validate. It only picks keys from the custom report whitelist (src/modules/reports/custom.ts); it never writes SQL.
import { ENTITIES, ENTITY_BY_KEY, type Entity } from '@/modules/reports/custom';
import type { RangePreset } from '@/modules/reports/range';

export interface NlReportDraft {
  object: string;
  mode: 'summary';
  groupBy: string[];
  measures: string[];
  fields: string[];
  filters: { field: string; value: string }[];
  chart: 'bar' | 'line' | 'none';
  preset: Exclude<RangePreset, 'custom'>;
  title: string;
}

const ENTITY_WORDS: [RegExp, string][] = [
  [/\bcalls?\b|\bdial(l?ed|s)?\b|\btalk time\b/, 'calls'],
  [/\b(site )?visits?\b|\bshowings?\b|\bno[\s-]?shows?\b/, 'visits'],
  [/\blistings?\b|\bpropert(y|ies)\b|\binventory\b/, 'listings'],
  [/\bbookings?\b|\bbooked units?\b/, 'bookings'],
  [/\bcommissions?\b|\bbrokerage\b|\bpayouts?\b/, 'commissions'],
  [/\bleases?\b|\brenewals?\b|\bdeposits?\b/, 'leases'],
  [/\btasks?\b|\bfollow[\s-]?ups?\b|\boverdue\b/, 'tasks'],
  [/\bleads?\b|\benquir(y|ies)\b|\bconversion\b/, 'leads'],
];

const DIM_WORDS: Record<string, RegExp> = {
  agent: /\b(agents?|person|people|team member|salesperson|who)\b/,
  source: /\b(sources?|channels?|portals?)\b/,
  stage: /\bstages?\b/,
  status: /\bstatus(es)?\b/,
  temperature: /\btemperature\b/,
  intent: /\bintents?\b/,
  campaign: /\bcampaigns?\b/,
  segment: /\bsegments?\b/,
  month: /\b(month|monthly|months)\b/,
  day: /\b(day|daily|days|date)\b/,
  direction: /\bdirection\b|\binbound vs outbound\b/,
  outcome: /\boutcomes?\b|\bdispositions?\b/,
  type: /\btypes?\b/,
  booked_via: /\bbooked via\b/,
  micro_market: /\b(areas?|micro[\s-]?markets?|locations?|localit(y|ies))\b/,
  bhk: /\bbhk\b|\bconfiguration\b/,
  furnishing: /\bfurnishing\b/,
  project: /\bprojects?\b/,
  beneficiary: /\bbeneficiar(y|ies)\b/,
  person: /\b(person|people)\b/,
  renewal: /\brenewals?\b/,
  agreement: /\bagreements?\b/,
  priority: /\bpriorit(y|ies)\b/,
};

const MEASURE_WORDS: Record<string, RegExp> = {
  conversion: /\bconversion( rate)?\b|\bconvert(ed)? %|\bwin rate\b/,
  won: /\bwon\b|\bclosed\b/,
  hot: /\bhot\b/,
  visited: /\bvisited\b/,
  avg_score: /\b(average|avg) score\b/,
  avg_budget: /\b(average|avg) budget\b/,
  connected: /\bconnected\b/,
  connect_pct: /\bconnect(ion)? rate\b|\bconnect %/,
  talk_min: /\btalk (time|minutes)\b/,
  avg_talk: /\b(average|avg) talk\b/,
  completed: /\bcompleted\b|\bdone visits\b/,
  no_show: /\bno[\s-]?shows?\b/,
  avg_price: /\b(average|avg) price\b/,
  avg_rent: /\b(average|avg) rent\b/,
  enquiries: /\benquiries\b/,
  views: /\bviews\b/,
  agreement_value: /\bagreement value\b|\bsales value\b|\brevenue\b/,
  booking_amount: /\bbooking amount\b/,
  amount: /\bamount\b|\bhow much\b|\bvalue\b/,
  gst: /\bgst\b/,
  tds: /\btds\b/,
  rent: /\btotal rent\b|\brent roll\b/,
  deposits: /\bdeposits\b/,
  done: /\bdone\b|\bcompleted tasks\b/,
  overdue: /\boverdue\b/,
};

const PRESETS: [RegExp, NlReportDraft['preset']][] = [
  [/\btoday\b/, 'today'],
  [/\blast month\b|\bprevious month\b/, 'last_month'],
  [/\bthis month\b|\bmonth to date\b|\bmtd\b/, 'mtd'],
  [/\bthis quarter\b|\bqtd\b/, 'qtd'],
  [/\bthis (fy|financial year|year)\b|\bfytd\b/, 'fy'],
  [/\b(last|past) (90 days|3 months|quarter)\b/, '90d'],
  [/\b(this|last|past) week\b|\b(last|past) 7 days\b/, '7d'],
  [/\b(last|past) (30 days|month)\b/, '30d'],
];

const LEAD_FILTERS: [RegExp, { field: string; value: string }][] = [
  [/\bhot leads?\b/, { field: 'temperature', value: 'Hot' }],
  [/\bwarm leads?\b/, { field: 'temperature', value: 'Warm' }],
  [/\bcold leads?\b/, { field: 'temperature', value: 'Cold' }],
  [/\blost leads?\b/, { field: 'status', value: 'Lost' }],
  [/\bnew leads?\b/, { field: 'status', value: 'New' }],
  [/\brent(al)? leads?\b|\btenants?\b/, { field: 'intent', value: 'Rent' }],
  [/\bbuyers?\b|\bbuy leads?\b/, { field: 'intent', value: 'Buy' }],
];

function pickEntity(t: string): Entity {
  for (const [re, key] of ENTITY_WORDS) if (re.test(t)) return ENTITY_BY_KEY.get(key)!;
  return ENTITIES[0]!;
}

/** Turns "leads by source this month with conversion" into a custom report draft. */
export function parseNlReport(input: string): NlReportDraft {
  const t = ` ${input.toLowerCase().replace(/[^a-z0-9%\s-]/g, ' ').replace(/\s+/g, ' ')} `;
  const e = pickEntity(t);
  const dimKeys = new Set(e.dims.map((d) => d.key));
  const measureKeys = new Set(e.measures.map((m) => m.key));

  // Groupings come after "by", "per" or "for each"; fall back to any dimension word.
  const groupBy: string[] = [];
  const after = /\b(?:by|per|for each|split by|broken down by|across)\s+([a-z\s-]+?)(?=\s+(?:and|this|last|past|today|in|for|with|from|over|during|$)|\s*$)/g;
  const chunks = [...t.matchAll(after)].map((m) => ` ${m[1]} `);
  const scan = chunks.length ? chunks : [t];
  for (const chunk of scan) {
    for (const [key, re] of Object.entries(DIM_WORDS)) {
      if (dimKeys.has(key) && re.test(chunk) && !groupBy.includes(key) && groupBy.length < 2) groupBy.push(key);
    }
  }
  if (!groupBy.length) {
    const fallback = ['source', 'agent', 'status', 'type', 'project'].find((k) => dimKeys.has(k)) ?? e.dims[0]!.key;
    groupBy.push(fallback);
  }

  const measures = ['count'];
  for (const [key, re] of Object.entries(MEASURE_WORDS)) {
    if (measureKeys.has(key) && re.test(t) && !measures.includes(key) && measures.length < 6) measures.push(key);
  }

  const filters: NlReportDraft['filters'] = [];
  if (e.key === 'leads') {
    for (const [re, f] of LEAD_FILTERS) if (re.test(t) && !groupBy.includes(f.field) && !filters.some((x) => x.field === f.field)) filters.push(f);
  }

  const preset = PRESETS.find(([re]) => re.test(t))?.[1] ?? '30d';
  const chart: NlReportDraft['chart'] = groupBy[0] === 'month' || groupBy[0] === 'day' ? 'line' : 'bar';
  const label = (k: string) => e.dims.find((d) => d.key === k)?.label.toLowerCase() ?? k;
  const title = `${e.label} by ${groupBy.map(label).join(' and ')}`;
  return { object: e.key, mode: 'summary', groupBy, measures, fields: [], filters, chart, preset, title };
}
