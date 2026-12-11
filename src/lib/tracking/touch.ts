// First-touch / last-touch attribution, shared by the client tracker and server actions. Pure, no deps.
// Cookies are first party and never leave the site unless the visitor submits a form (then they ride on the lead).

export const FIRST_TOUCH_COOKIE = 'pp_ft';
export const LAST_TOUCH_COOKIE = 'pp_lt';
export const CONSENT_COOKIE = 'pp_consent';
export const LEAD_COOKIE = 'pp_lid';
export const TOUCH_MAX_AGE_DAYS = 90;

export interface Touch {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  gclid?: string;
  fbclid?: string;
  landingPage?: string;
  referrer?: string;
  at?: string;
}

const PARAMS: [keyof Touch, string][] = [
  ['utmSource', 'utm_source'],
  ['utmMedium', 'utm_medium'],
  ['utmCampaign', 'utm_campaign'],
  ['utmTerm', 'utm_term'],
  ['utmContent', 'utm_content'],
  ['gclid', 'gclid'],
  ['fbclid', 'fbclid'],
];

const clip = (s: string, n = 300): string => s.slice(0, n);

/**
 * The touch this page view represents, or null when it is not a new marketing touch
 * (no campaign params and the referrer is this site or empty).
 */
export function touchFromLocation(href: string, referrer: string, now: Date = new Date()): Touch | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const t: Touch = {};
  for (const [k, p] of PARAMS) {
    const v = url.searchParams.get(p);
    if (v) t[k] = clip(v.trim());
  }
  let externalRef: string | undefined;
  if (referrer) {
    try {
      const r = new URL(referrer);
      if (r.host !== url.host) externalRef = clip(`${r.origin}${r.pathname}`, 500);
    } catch {
      /* ignore bad referrer */
    }
  }
  const hasParams = Object.keys(t).length > 0;
  if (!hasParams && !externalRef) return null;
  if (!hasParams && externalRef) {
    // Organic or referral visit: infer source from the referrer host.
    const host = new URL(externalRef).hostname.replace(/^www\./, '');
    const search = /(^|\.)google\.|bing\.com|duckduckgo\.com|yahoo\./.test(host);
    const social = /facebook\.com|instagram\.com|t\.co|twitter\.com|x\.com|linkedin\.com|youtube\.com|whatsapp/.test(host);
    t.utmSource = host;
    t.utmMedium = search ? 'organic' : social ? 'social' : 'referral';
  }
  t.landingPage = clip(`${url.pathname}${url.search}`, 500);
  if (externalRef) t.referrer = externalRef;
  t.at = now.toISOString();
  return t;
}

export function encodeTouch(t: Touch): string {
  return encodeURIComponent(JSON.stringify(t));
}

export function decodeTouch(raw: string | undefined | null): Touch | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as unknown;
    if (!v || typeof v !== 'object') return undefined;
    const out: Touch = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === 'string' && (PARAMS.some(([key]) => key === k) || k === 'landingPage' || k === 'referrer' || k === 'at')) {
        (out as Record<string, string>)[k] = clip(val, 500);
      }
    }
    return out;
  } catch {
    return undefined;
  }
}

export interface ConsentState {
  analytics: boolean;
  marketing: boolean;
  version: string;
}
export const CONSENT_VERSION = '1';

export function encodeConsent(c: ConsentState): string {
  return `${c.analytics ? 1 : 0}.${c.marketing ? 1 : 0}.${c.version}`;
}
export function decodeConsent(raw: string | undefined | null): ConsentState | null {
  const m = raw ? /^([01])\.([01])\.(\w+)$/.exec(raw) : null;
  return m ? { analytics: m[1] === '1', marketing: m[2] === '1', version: m[3]! } : null;
}
