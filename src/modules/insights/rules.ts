// Pure helpers for market insights. Unit tested.

/** Median of a list; null for an empty list. */
export function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : Math.round((v[mid - 1]! + v[mid]!) / 2);
}

/** Percentage change from a to b, rounded to one decimal; null when either side is missing or a is 0. */
export function changePct(a: number | null, b: number | null): number | null {
  if (a == null || b == null || a === 0) return null;
  return Math.round(((b - a) / a) * 1000) / 10;
}

export const SALE_TYPES = ['resale', 'new_project', 'pre_leased', 'redevelopment'] as const;
export const RENT_TYPES = ['rent', 'lease'] as const;

/** Monthly rent per carpet sq ft in paise, or null when area is missing. */
export function rentPerSqftPaise(rentPaiseMonthly: number | null, carpetSqft: number | null): number | null {
  if (!rentPaiseMonthly || !carpetSqft || carpetSqft <= 0) return null;
  return Math.round(rentPaiseMonthly / carpetSqft);
}
