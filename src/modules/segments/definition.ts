// Segment definition: a small list of lead rules joined with "all" or "any". Pure, shared by the builder and server.
import { z } from 'zod';
import { formatINRCompact } from '@/lib/format';

export const ENUM_FIELDS = {
  intent: { label: 'Intent', options: ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] },
  status: { label: 'Status', options: ['new', 'open', 'won', 'lost', 'junk', 'dormant'] },
  temperature: { label: 'Temperature', options: ['hot', 'warm', 'cold'] },
} as const;
export const ID_FIELDS = { stage: 'Stage', source: 'Source', area: 'Area', owner: 'Owner', tag: 'Tag' } as const;
export const NUMBER_FIELDS = {
  budget_at_most: 'Budget up to (₹)',
  budget_at_least: 'Budget at least (₹)',
  score_at_least: 'Score at least',
  score_at_most: 'Score at most',
  created_within_days: 'Came in within (days)',
  quiet_for_days: 'No activity for (days)',
} as const;
export const BOOL_FIELDS = { nri: 'NRI', has_email: 'Has an email', has_whatsapp: 'Has WhatsApp', marketing_consent: 'Agreed to marketing' } as const;

export const OPTION_LABEL: Record<string, string> = {
  buy: 'Buy', rent: 'Rent', lease: 'Lease', invest: 'Invest', sell: 'Sell', let_out: 'Let out',
  new: 'New', open: 'Open', won: 'Won', lost: 'Lost', junk: 'Junk', dormant: 'Dormant',
  hot: 'Hot', warm: 'Warm', cold: 'Cold',
};

type EnumField = keyof typeof ENUM_FIELDS;
type IdField = keyof typeof ID_FIELDS;
type NumberField = keyof typeof NUMBER_FIELDS;
type BoolField = keyof typeof BOOL_FIELDS;

const enumKeys = Object.keys(ENUM_FIELDS) as [EnumField, ...EnumField[]];
const idKeys = Object.keys(ID_FIELDS) as [IdField, ...IdField[]];
const numKeys = Object.keys(NUMBER_FIELDS) as [NumberField, ...NumberField[]];
const boolKeys = Object.keys(BOOL_FIELDS) as [BoolField, ...BoolField[]];

export const ruleSchema = z.union([
  z.object({ field: z.enum(enumKeys), values: z.array(z.string().max(20)).min(1).max(10) }),
  z.object({ field: z.enum(idKeys), ids: z.array(z.uuid()).min(1).max(50) }),
  z.object({ field: z.enum(numKeys), value: z.number().min(0).max(1e12) }),
  z.object({ field: z.enum(boolKeys), value: z.boolean() }),
]);
export type SegmentRule = z.infer<typeof ruleSchema>;

export const definitionSchema = z.object({
  match: z.enum(['all', 'any']).default('all'),
  rules: z.array(ruleSchema).max(20).default([]),
});
export type SegmentDefinition = z.infer<typeof definitionSchema>;

export const EMPTY_DEFINITION: SegmentDefinition = { match: 'all', rules: [] };

export function isEnumField(f: string): f is EnumField {
  return f in ENUM_FIELDS;
}
export function isIdField(f: string): f is IdField {
  return f in ID_FIELDS;
}
export function isNumberField(f: string): f is NumberField {
  return f in NUMBER_FIELDS;
}

export function fieldLabel(f: string): string {
  return (
    (ENUM_FIELDS as Record<string, { label: string }>)[f]?.label ??
    (ID_FIELDS as Record<string, string>)[f] ??
    (NUMBER_FIELDS as Record<string, string>)[f] ??
    (BOOL_FIELDS as Record<string, string>)[f] ??
    f
  );
}

/** Drops enum values that are not real options, so a stale definition never builds bad SQL. */
export function cleanDefinition(d: SegmentDefinition): SegmentDefinition {
  const rules = d.rules
    .map((r) => {
      if ('values' in r) {
        const allowed = ENUM_FIELDS[r.field as EnumField].options as readonly string[];
        return { ...r, values: r.values.filter((v) => allowed.includes(v)) };
      }
      return r;
    })
    .filter((r) => !('values' in r) || r.values.length > 0);
  return { match: d.match, rules };
}

/** One readable line, e.g. "Intent is Buy, Area is 2 picked, Score at least 60". */
export function describeDefinition(d: SegmentDefinition, names: Record<string, string> = {}): string {
  if (!d.rules.length) return 'Every lead';
  const parts = d.rules.map((r) => {
    const label = fieldLabel(r.field);
    if ('values' in r) return `${label} is ${r.values.map((v) => OPTION_LABEL[v] ?? v).join(' or ')}`;
    if ('ids' in r) return `${label} is ${r.ids.length === 1 ? names[r.ids[0]!] ?? '1 picked' : `${r.ids.length} picked`}`;
    if (typeof r.value === 'boolean') return `${label}: ${r.value ? 'yes' : 'no'}`;
    return `${label} ${r.field.startsWith('budget') ? formatINRCompact(r.value * 100) : r.value}`;
  });
  return parts.join(d.match === 'all' ? ', ' : ' or ');
}
