// Requirement chips for the kiosk and the front desk quick-add. Pure: safe on client and server.
// A visitor taps "Rent", "2 BHK", "Under ₹1L" and "Lokhandwala"; chipsToRequirement() turns that into the
// requirement captureLead() stores on the lead, and requirementLabel() into "2 BHK rent Lokhandwala".
import { z } from 'zod';

export const INTENT_CHIPS = [
  { id: 'buy', label: 'Buy a home' },
  { id: 'rent', label: 'Rent a home' },
  { id: 'commercial', label: 'Office or shop' },
  { id: 'sell', label: 'Sell my property' },
  { id: 'let_out', label: 'Rent out my property' },
] as const;
export type IntentChip = (typeof INTENT_CHIPS)[number]['id'];

export const BHK_CHIPS = [
  { id: '1rk', label: '1 RK', min: 0, max: 0 },
  { id: '1', label: '1 BHK', min: 1, max: 1 },
  { id: '2', label: '2 BHK', min: 2, max: 2 },
  { id: '3', label: '3 BHK', min: 3, max: 3 },
  { id: '4+', label: '4 BHK or more', min: 4, max: 6 },
] as const;
export type BhkChip = (typeof BHK_CHIPS)[number]['id'];

const LAKH = 100_000 * 100; // paise
const CRORE = 100 * LAKH;
const THOUSAND = 1_000 * 100;

/** Sale budgets (buy) and monthly rent budgets (rent, commercial). min/max in paise; null means open. */
export const BUDGET_CHIPS = {
  sale: [
    { id: 's1', label: 'Under ₹1 Cr', min: null, max: CRORE },
    { id: 's2', label: '₹1 to 2 Cr', min: CRORE, max: 2 * CRORE },
    { id: 's3', label: '₹2 to 4 Cr', min: 2 * CRORE, max: 4 * CRORE },
    { id: 's4', label: '₹4 Cr or more', min: 4 * CRORE, max: null },
  ],
  rent: [
    { id: 'r1', label: 'Under ₹50K a month', min: null, max: 50 * THOUSAND },
    { id: 'r2', label: '₹50K to 1L a month', min: 50 * THOUSAND, max: LAKH },
    { id: 'r3', label: '₹1 to 2L a month', min: LAKH, max: 2 * LAKH },
    { id: 'r4', label: '₹2L a month or more', min: 2 * LAKH, max: null },
  ],
} as const;
export type BudgetChip = (typeof BUDGET_CHIPS)['sale' | 'rent'][number]['id'];
const ALL_BUDGETS = [...BUDGET_CHIPS.sale, ...BUDGET_CHIPS.rent];

export const chipsSchema = z.object({
  intent: z.enum(INTENT_CHIPS.map((c) => c.id) as [IntentChip, ...IntentChip[]]),
  bhk: z.array(z.enum(BHK_CHIPS.map((c) => c.id) as [BhkChip, ...BhkChip[]])).max(5).default([]),
  budget: z.enum(ALL_BUDGETS.map((c) => c.id) as [BudgetChip, ...BudgetChip[]]).optional(),
  /** micro_markets.id values. */
  areas: z.array(z.uuid()).max(6).default([]),
});
export type Chips = z.input<typeof chipsSchema>;
export type ChipsParsed = z.output<typeof chipsSchema>;

/** Which budget list applies to an intent (none for owners). */
export function budgetKindFor(intent: IntentChip): 'sale' | 'rent' | null {
  if (intent === 'buy') return 'sale';
  if (intent === 'rent' || intent === 'commercial') return 'rent';
  return null;
}

/** BHK only means something for homes being bought or rented. */
export function bhkApplies(intent: IntentChip): boolean {
  return intent === 'buy' || intent === 'rent';
}

export interface ChipRequirement {
  intent: 'buy' | 'rent' | 'lease' | 'sell' | 'let_out';
  segment: 'residential' | 'commercial';
  propertyTypes: string[];
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  microMarketIds: string[];
}

/** Maps tapped chips to the requirement stored on the lead. Ignores chips that do not apply to the intent. */
export function chipsToRequirement(raw: Chips): ChipRequirement {
  const c = chipsSchema.parse(raw);
  const commercial = c.intent === 'commercial';
  const intent: ChipRequirement['intent'] = c.intent === 'commercial' ? 'lease' : c.intent;
  const bhks = bhkApplies(c.intent) ? BHK_CHIPS.filter((b) => c.bhk.includes(b.id)) : [];
  const kind = budgetKindFor(c.intent);
  const budget = kind ? BUDGET_CHIPS[kind].find((b) => b.id === c.budget) : undefined;
  const isRent = kind === 'rent';
  return {
    intent,
    segment: commercial ? 'commercial' : 'residential',
    propertyTypes: commercial ? ['office', 'shop', 'showroom'] : [],
    bhkMin: bhks.length ? Math.min(...bhks.map((b) => b.min)) : null,
    bhkMax: bhks.length ? Math.max(...bhks.map((b) => b.max)) : null,
    budgetMinPaise: !isRent && budget ? budget.min : null,
    budgetMaxPaise: !isRent && budget ? budget.max : null,
    rentMaxPaise: isRent && budget ? budget.max : null,
    microMarketIds: [...new Set(c.areas)],
  };
}

const INTENT_WORD: Record<IntentChip, string> = {
  buy: 'buy',
  rent: 'rent',
  commercial: 'commercial lease',
  sell: 'selling',
  let_out: 'renting out',
};

/** "2 BHK rent Lokhandwala", "3 or 4 BHK buy Versova, Juhu", "Commercial lease Andheri West". */
export function requirementLabel(raw: Chips, areaName: (id: string) => string | undefined): string {
  const c = chipsSchema.parse(raw);
  const parts: string[] = [];
  if (bhkApplies(c.intent) && c.bhk.length) {
    const picked = BHK_CHIPS.filter((b) => c.bhk.includes(b.id));
    if (picked.length === 1) parts.push(picked[0]!.label);
    else parts.push(`${picked.map((b) => (b.id === '1rk' ? '1RK' : b.id)).join(' or ')} BHK`);
  }
  parts.push(INTENT_WORD[c.intent]);
  const names = c.areas.map(areaName).filter((n): n is string => !!n);
  if (names.length) parts.push(names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : ''));
  const s = parts.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Budget chip label for an intent, for summaries. */
export function budgetLabel(intent: IntentChip, id: BudgetChip | undefined): string | null {
  const kind = budgetKindFor(intent);
  if (!kind || !id) return null;
  return BUDGET_CHIPS[kind].find((b) => b.id === id)?.label ?? null;
}
