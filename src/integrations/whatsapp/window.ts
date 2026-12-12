// WhatsApp customer service window. Free-form replies are allowed for 24 hours after the customer's last
// message; outside it only approved templates can be sent. Pure helpers, safe on client and server.

export const WINDOW_HOURS = 24;
const WINDOW_MS = WINDOW_HOURS * 3_600_000;

type When = Date | string | number | null | undefined;

function ms(v: When): number | null {
  if (v === null || v === undefined) return null;
  const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/** When the window closes, or null when the customer has never written. */
export function windowClosesAt(lastInboundAt: When): Date | null {
  const t = ms(lastInboundAt);
  return t === null ? null : new Date(t + WINDOW_MS);
}

export function isWindowOpen(lastInboundAt: When, now: When = Date.now()): boolean {
  const close = windowClosesAt(lastInboundAt);
  const n = ms(now) ?? Date.now();
  return !!close && close.getTime() > n;
}

/** Milliseconds left in the window (0 when closed). */
export function windowRemainingMs(lastInboundAt: When, now: When = Date.now()): number {
  const close = windowClosesAt(lastInboundAt);
  const n = ms(now) ?? Date.now();
  return close ? Math.max(0, close.getTime() - n) : 0;
}

/** Short label for the composer: "Window open, 3 h 20 min left" or "Window closed". */
export function windowLabel(lastInboundAt: When, now: When = Date.now()): string {
  const left = windowRemainingMs(lastInboundAt, now);
  if (left <= 0) return lastInboundAt ? 'Window closed. Templates only.' : 'No reply yet. Templates only.';
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  return h > 0 ? `Window open, ${h} h ${m} min left` : `Window open, ${m} min left`;
}

/** Free-form kinds need the window; templates never do; internal notes never leave the building. */
export function needsWindow(kind: 'text' | 'media' | 'interactive' | 'template' | 'note'): boolean {
  return kind === 'text' || kind === 'media' || kind === 'interactive';
}
