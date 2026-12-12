// Pure walk-in rules: re-visit detection, consent text, the thank-you message. No I/O, unit tested.
import { phoneKey } from '@/modules/leads/capture-schema';

/** Shown on the kiosk, the door QR page and the front desk form, and stored as consent evidence. */
export const WALKIN_CONSENT_TEXT =
  'I agree that Pranjal Properties may record my visit and contact me about my requirement by call, WhatsApp, SMS or email.';
export const WALKIN_MARKETING_TEXT = 'Send me matching properties on WhatsApp. I can opt out any time by replying STOP.';
export const WALKIN_NOTICE_VERSION = 'walkin-v1';

export interface PriorVisit {
  phone: string;
  checkedInAt: Date;
}

export interface RevisitInfo {
  isRevisit: boolean;
  /** Earlier walk-ins (not counting the current one). */
  previousVisits: number;
  lastVisitAt: Date | null;
  /** True when the person is already a contact, even without an earlier walk-in (enquired online, called). */
  knownContact: boolean;
}

/**
 * A visitor is a re-visit when the same mobile (last 10 digits) walked in before, at any branch, earlier than
 * `now` minus a short grace window (so a double tap on the kiosk is not counted as a second visit).
 */
export function detectRevisit(phone: string, prior: PriorVisit[], opts: { now?: Date; knownContact?: boolean; graceMs?: number } = {}): RevisitInfo {
  const key = phoneKey(phone);
  const now = (opts.now ?? new Date()).getTime();
  const grace = opts.graceMs ?? 10 * 60_000;
  const earlier = key
    ? prior.filter((p) => phoneKey(p.phone) === key && p.checkedInAt.getTime() < now - grace).sort((a, b) => b.checkedInAt.getTime() - a.checkedInAt.getTime())
    : [];
  return {
    isRevisit: earlier.length > 0 || !!opts.knownContact,
    previousVisits: earlier.length,
    lastVisitAt: earlier[0]?.checkedInAt ?? null,
    knownContact: !!opts.knownContact,
  };
}

export interface ShareItem {
  code: string;
  title: string;
  priceLabel: string;
  url: string;
}

/** WhatsApp thank-you body. Plain and short; no claims about the firm beyond the visit itself. */
export function thankYouText(orgName: string, firstName: string, items: ShareItem[], agentName: string | null): string {
  const hi = `Hi ${firstName}, thank you for visiting ${orgName} today.`;
  const who = agentName ? `${agentName} will help you from here.` : 'Our team will call you shortly.';
  if (!items.length) return `${hi} ${who}`;
  const lines = items.map((it, i) => `${i + 1}. ${it.title}, ${it.priceLabel}\n${it.url}`);
  return `${hi} Here are ${items.length === 1 ? 'a home' : `${items.length} options`} that fit what you told us:\n\n${lines.join('\n\n')}\n\n${who}`;
}

/** Status of a walk-in row for the front desk log. */
export type WalkInStatus = 'waiting' | 'with_agent' | 'left';
export function walkInStatus(r: { attendedAt: Date | string | null; leftAt: Date | string | null }): WalkInStatus {
  if (r.leftAt) return 'left';
  if (r.attendedAt) return 'with_agent';
  return 'waiting';
}

/** Minutes waited so far (or until attended). */
export function waitMinutes(r: { checkedInAt: Date | string; attendedAt: Date | string | null }, now: Date = new Date()): number {
  const start = new Date(r.checkedInAt).getTime();
  const end = r.attendedAt ? new Date(r.attendedAt).getTime() : now.getTime();
  return Math.max(0, Math.round((end - start) / 60_000));
}
