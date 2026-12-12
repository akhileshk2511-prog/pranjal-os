// Pure helpers for the owner portal and the weekly owner report. Unit tested.
import { formatCount, formatINR, formatRent } from '@/lib/format';

/** "Rahul Sharma" -> "Rahul S." Owners never see a prospect's full name or number. */
export function maskName(full: string | null | undefined): string {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A client';
  const first = parts[0]!;
  const last = parts.length > 1 ? parts[parts.length - 1]! : '';
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first;
}

export const LISTING_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', available: 'Live', on_hold: 'On hold', under_offer: 'Under offer', sold: 'Sold', rented: 'Rented', off_market: 'Off market', expired: 'Expired',
};

export const VISIT_STATUS_LABEL: Record<string, string> = {
  requested: 'Requested', scheduled: 'Scheduled', confirmed: 'Confirmed', checked_in: 'In progress', completed: 'Done', no_show: 'Client did not come',
  cancelled: 'Cancelled', rescheduled: 'Rescheduled',
};

export const OFFER_STATUS_LABEL: Record<string, string> = {
  made: 'Open', countered: 'Countered', accepted: 'Accepted', rejected: 'Declined', withdrawn: 'Withdrawn', expired: 'Expired',
};

export const BUDGET_REACTION_LABEL: Record<string, string> = { within: 'Price fits their budget', stretch: 'A stretch on price', over: 'Above their budget' };

export function listingPrice(l: { listingType: string; pricePaise: number | null; rentPaiseMonthly: number | null }): string {
  if ((l.listingType === 'rent' || l.listingType === 'lease') && l.rentPaiseMonthly) return formatRent(l.rentPaiseMonthly);
  if (l.pricePaise) return formatINR(l.pricePaise);
  return 'Price on request';
}

export interface WeeklyListingStat {
  code: string;
  title: string;
  /** Views since the last report (or total views on the first report). */
  views: number;
  enquiries: number;
  visits: number;
  shares: number;
}

/** ISO week label in IST, for example 2026-W50. Used to send one report per owner per week. */
export function isoWeek(now: Date): string {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** WhatsApp body for the weekly owner report. Plain text, no em dashes. */
export function weeklyReportText(i: { firstName: string; orgName: string; stats: WeeklyListingStat[]; portalUrl: string }): string {
  const lines = [`Hi ${i.firstName}, here is how your ${i.stats.length === 1 ? 'property' : 'properties'} did this week with ${i.orgName}:`, ''];
  for (const s of i.stats) {
    lines.push(`${s.title} (${s.code})`);
    lines.push(`${formatCount(s.views)} views, ${formatCount(s.enquiries)} enquiries, ${formatCount(s.visits)} site visits, ${formatCount(s.shares)} shares`);
    lines.push('');
  }
  const totals = i.stats.reduce((a, s) => ({ e: a.e + s.enquiries, v: a.v + s.visits }), { e: 0, v: 0 });
  if (totals.e === 0 && totals.v === 0) lines.push('A quiet week. Your agent may suggest a fresh photo set or a price review.');
  lines.push(`See every enquiry and visit feedback in your owner portal: ${i.portalUrl}`);
  lines.push('Reply STOP to stop these weekly updates.');
  return lines.join('\n');
}
