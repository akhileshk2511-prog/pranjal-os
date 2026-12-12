// Price suggestion maths, pure so it is unit tested: rate per square foot of carpet from comparable listings, the
// middle half as the range, a confidence from how many and how close the comparables are.
import { formatINR, formatINRCompact } from '@/lib/format';

export interface Comparable {
  code: string;
  bhk: number | null;
  carpetSqft: number;
  amountPaise: number;
  status: string;
  sameBuilding: boolean;
  sameArea: boolean;
}

export interface Subject {
  code: string;
  monthly: boolean;
  carpetSqft: number;
  bhk: number | null;
  currentPaise: number | null;
  areaName: string | null;
}

export interface PriceSuggestion {
  suggestedPaise: number;
  lowPaise: number;
  highPaise: number;
  ratePerSqftPaise: number;
  confidence: 'high' | 'medium' | 'low';
  monthly: boolean;
  compsUsed: number;
  /** Positive when the current price is above the suggestion, as a percentage. */
  gapPercent: number | null;
  comps: (Comparable & { ratePerSqftPaise: number })[];
  reasons: string[];
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Rounds to a figure people quote: nearest 500 for rents, nearest 50,000 below 1 crore, else nearest 1 lakh. */
export function roundQuote(paise: number, monthly: boolean): number {
  const rupees = paise / 100;
  const step = monthly ? 500 : rupees < 1_00_00_000 ? 50_000 : 1_00_000;
  return Math.round(rupees / step) * step * 100;
}

export function suggestPrice(subject: Subject, comps: Comparable[]): PriceSuggestion | null {
  const usable = comps.filter((c) => c.carpetSqft > 0 && c.amountPaise > 0 && c.code !== subject.code);
  if (usable.length < 2 || subject.carpetSqft <= 0) return null;
  const withRate = usable.map((c) => ({ ...c, ratePerSqftPaise: Math.round(c.amountPaise / c.carpetSqft) }));
  // Same building counts double; it is the best evidence a broker has.
  const weighted = withRate.flatMap((c) => (c.sameBuilding ? [c.ratePerSqftPaise, c.ratePerSqftPaise] : [c.ratePerSqftPaise])).sort((a, b) => a - b);
  const mid = quantile(weighted, 0.5);
  const low = quantile(weighted, 0.25);
  const high = quantile(weighted, 0.75);
  const suggestedPaise = roundQuote(mid * subject.carpetSqft, subject.monthly);
  const lowPaise = roundQuote(low * subject.carpetSqft, subject.monthly);
  const highPaise = roundQuote(high * subject.carpetSqft, subject.monthly);
  const sameBuilding = withRate.filter((c) => c.sameBuilding).length;
  const sameArea = withRate.filter((c) => c.sameArea).length;
  const spread = mid > 0 ? (high - low) / mid : 1;
  const confidence: PriceSuggestion['confidence'] = withRate.length >= 5 && spread < 0.25 && sameArea >= 3 ? 'high' : withRate.length >= 3 && spread < 0.45 ? 'medium' : 'low';
  const gapPercent = subject.currentPaise ? Math.round(((subject.currentPaise - suggestedPaise) / suggestedPaise) * 1000) / 10 : null;
  const per = subject.monthly ? ' a month' : '';
  const reasons = [
    `${withRate.length} comparable listings${sameArea ? `, ${sameArea} in ${subject.areaName ?? 'the same area'}` : ''}${sameBuilding ? `, ${sameBuilding} in the same building` : ''}.`,
    `Middle rate ${formatINR(Math.round(mid))} per sq ft of carpet, so about ${formatINRCompact(suggestedPaise)}${per} for ${subject.carpetSqft.toLocaleString('en-IN')} sq ft.`,
    `Half of the comparables sit between ${formatINRCompact(lowPaise)} and ${formatINRCompact(highPaise)}${per}.`,
  ];
  if (gapPercent != null && Math.abs(gapPercent) >= 5) {
    reasons.push(gapPercent > 0 ? `The current ask is ${gapPercent}% above the middle; expect fewer enquiries or a longer wait.` : `The current ask is ${Math.abs(gapPercent)}% below the middle; there may be room to ask more.`);
  }
  if (confidence === 'low') reasons.push('Few or widely spread comparables, so treat this as a rough guide.');
  return { suggestedPaise, lowPaise, highPaise, ratePerSqftPaise: Math.round(mid), confidence, monthly: subject.monthly, compsUsed: withRate.length, gapPercent, comps: withRate.slice(0, 12), reasons };
}
