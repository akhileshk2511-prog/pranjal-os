// Indian formatting (design-system.md section 8). Locale en-IN, timezone Asia/Kolkata.
// Money arrives as paise (bigint in DB, number in JS, safe up to about ₹90 lakh crore).

const TZ = 'Asia/Kolkata';
const LAKH = 1_00_000;
const CRORE = 1_00_00_000;

const groupInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const group2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function trimDecimals(n: number, max: number): string {
  return Number(n.toFixed(max)).toString();
}

/** ₹1,25,00,000. Pass showPaise for receipts (₹12,50,000.50). */
export function formatINR(paise: number, opts: { showPaise?: boolean } = {}): string {
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : '';
  const abs = Math.abs(rupees);
  const body = opts.showPaise && abs % 1 !== 0 ? group2.format(abs) : groupInt.format(Math.round(abs));
  return `${sign}₹${body}`;
}

/** ₹1.25 Cr, ₹85 L, ₹85K. Under ₹1,000 shows full rupees. */
export function formatINRCompact(paise: number): string {
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : '';
  const abs = Math.abs(rupees);
  if (abs >= CRORE) return `${sign}₹${trimDecimals(abs / CRORE, 2)} Cr`;
  if (abs >= LAKH) return `${sign}₹${trimDecimals(abs / LAKH, 2)} L`;
  if (abs >= 1000) return `${sign}₹${trimDecimals(abs / 1000, 1)}K`;
  return `${sign}₹${groupInt.format(Math.round(abs))}`;
}

/** ₹85K/month */
export function formatRent(paise: number): string {
  return `${formatINRCompact(paise)}/month`;
}

/** ₹1.2 Cr to ₹4 Cr. Shared /month suffix only once. */
export function formatINRRange(minPaise: number, maxPaise: number, opts: { perMonth?: boolean } = {}): string {
  const s = `${formatINRCompact(minPaise)} to ${formatINRCompact(maxPaise)}`;
  return opts.perMonth ? `${s}/month` : s;
}

/** ₹41,400/sq ft */
export function formatPerSqft(paisePerSqft: number): string {
  return `${formatINR(paisePerSqft)}/sq ft`;
}

export type AreaBasis = 'carpet' | 'built-up' | 'super built-up';

/** 1,050 sq ft carpet */
export function formatArea(sqft: number, basis?: AreaBasis): string {
  const s = `${groupInt.format(Math.round(sqft))} sq ft`;
  return basis ? `${s} ${basis}` : s;
}

export const SQFT_PER_SQM = 10.7639;
export function sqftToSqm(sqft: number): number {
  return Number((sqft / SQFT_PER_SQM).toFixed(1));
}

export function formatCount(n: number): string {
  return groupInt.format(n);
}

export function formatPercent(n: number): string {
  return `${trimDecimals(n, 1)}%`;
}

/** "2 BHK", "1 RK", "Studio" */
export function formatBhk(bhk: number | null | undefined, kind?: 'rk' | 'studio'): string {
  if (kind === 'studio') return 'Studio';
  if (kind === 'rk') return `${bhk ?? 1} RK`;
  return `${bhk ?? 0} BHK`;
}

/** "Floor 7 of 22", "Ground of 4" */
export function formatFloor(floor: number, total?: number | null): string {
  const f = floor === 0 ? 'Ground' : floor < 0 ? 'Lower ground' : `Floor ${floor}`;
  return total ? `${f} of ${total}` : f;
}

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });

/** 11 Dec 2026 */
export function formatDate(d: Date | string): string {
  const parts = dateFmt.formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}`;
}

/** 4:30 PM */
export function formatTime(d: Date | string): string {
  return timeFmt.format(new Date(d)).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toUpperCase()}`);
}

function istDayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

/** "Just now", "5 min ago", "2 hr ago", "Yesterday, 4:30 PM", then "11 Dec 2026". */
export function formatRelative(d: Date | string, now: Date = new Date()): string {
  const date = new Date(d);
  const diffMs = now.getTime() - date.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (diffMs >= 0) {
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24 && istDayKey(date) === istDayKey(now)) return `${hrs} hr ago`;
    const yesterday = new Date(now.getTime() - 86_400_000);
    if (istDayKey(date) === istDayKey(yesterday)) return `Yesterday, ${formatTime(date)}`;
  }
  return formatDate(date);
}

/** Normalise an Indian phone to E.164 (+919820012345). Returns null if not plausible. */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return null;
}

/** +91 98200 12345 */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** +91 98XXX XX345 for restricted roles */
export function maskPhone(e164: string): string {
  const m = /^\+91(\d{2})\d{3}\d{2}(\d{3})$/.exec(e164);
  return m ? `+91 ${m[1]}XXX XX${m[2]}` : 'Hidden';
}

/** Parse "1.25 cr", "125 lakh", "85k", "1,25,00,000" into paise. Returns null when unparseable. */
export function parseINR(input: string): number | null {
  const s = input.toLowerCase().replace(/[₹,\s]/g, '').replace(/rs\.?/, '');
  const m = /^(\d+(?:\.\d+)?)(cr|crore|crores|l|lac|lakh|lakhs|k|thousand)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? '';
  const mult = unit.startsWith('c') ? CRORE : unit.startsWith('l') ? LAKH : unit.startsWith('k') || unit === 'thousand' ? 1000 : 1;
  return Math.round(n * mult * 100);
}
