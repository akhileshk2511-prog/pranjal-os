// Pure rules for the reviews screen. Unit tested.
import { npsOf } from '@/modules/nps/score';

/** Google review links we accept: Google Maps, Search or the short g.page and maps.app.goo.gl forms, https only. */
export function validGoogleReviewUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  return h === 'g.page' || h === 'maps.app.goo.gl' || h === 'search.google.com' || h === 'www.google.com' || h === 'google.com' || h === 'maps.google.com' || h === 'g.co';
}

export function reviewRequestText(firstName: string, orgName: string, link: string): string {
  const name = firstName.trim() || 'there';
  return `Hi ${name}, thank you for the kind words about ${orgName}. If you have a minute, a short Google review would help others find us: ${link}`;
}

export interface MonthScore {
  month: string; // YYYY-MM
  score: number;
}

/** NPS per calendar month (IST), oldest first, for the months that have answers. */
export function npsByMonth(rows: MonthScore[]): { month: string; nps: number; responses: number }[] {
  const by = new Map<string, number[]>();
  for (const r of rows) {
    const list = by.get(r.month) ?? [];
    list.push(r.score);
    by.set(r.month, list);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, scores]) => {
      const n = npsOf(scores);
      return { month, nps: n.nps ?? 0, responses: n.responses };
    });
}

/** "2026-11" to "Nov 2026". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}
