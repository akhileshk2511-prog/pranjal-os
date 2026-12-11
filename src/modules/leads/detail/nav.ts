// Previous/next lead navigation from the list order C1 stores in sessionStorage. Pure, client safe.
export const LEAD_ORDER_KEY = 'lead-list-order';

/** Reads the visible list order (JSON string[] of ids, or { ids }). */
export function readLeadOrder(): string[] {
  try {
    const raw = sessionStorage.getItem(LEAD_ORDER_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as unknown;
    const ids = Array.isArray(v) ? v : (v as { ids?: unknown })?.ids;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function neighbours(order: string[], id: string): { prev: string | null; next: string | null } {
  const i = order.indexOf(id);
  if (i < 0) return { prev: null, next: null };
  return { prev: order[i - 1] ?? null, next: order[i + 1] ?? null };
}
