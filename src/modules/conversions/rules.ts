// Pure rules for closed-loop ads: which CRM events go back to which platform, consent, and dedupe ids.
export type AdPlatform = 'meta' | 'google';
export type ConversionEvent = 'lead_qualified' | 'visit_done' | 'booking_confirmed' | 'deal_won';

export const CONVERSION_EVENTS: Record<ConversionEvent, { label: string; meta: string; google: string }> = {
  lead_qualified: { label: 'Lead qualified', meta: 'QualifiedLead', google: 'qualified_lead' },
  visit_done: { label: 'Site visit done', meta: 'SiteVisit', google: 'site_visit' },
  booking_confirmed: { label: 'Booking confirmed', meta: 'Purchase', google: 'booking' },
  deal_won: { label: 'Deal won', meta: 'Purchase', google: 'deal_won' },
};

export const isConversionEvent = (v: string): v is ConversionEvent => v in CONVERSION_EVENTS;

/** Latest status per consent purpose for one contact. */
export interface AdsConsentFacts {
  adsMatching?: 'granted' | 'withdrawn';
  marketing?: 'granted' | 'withdrawn';
  doNotContact?: boolean;
}

/**
 * DPDP: identifiers go to ad platforms only with a recorded opt-in. An explicit ads_matching grant counts,
 * or a marketing grant when ads matching was never withdrawn. Any withdrawal or do-not-contact wins.
 */
export function adsConsentAllowed(f: AdsConsentFacts): boolean {
  if (f.doNotContact) return false;
  if (f.adsMatching === 'withdrawn' || f.marketing === 'withdrawn') return false;
  return f.adsMatching === 'granted' || f.marketing === 'granted';
}

export interface TouchFacts {
  utmSource?: string | null;
  fbclid?: string | null;
  gclid?: string | null;
}

const META_SOURCES = /^(meta|facebook|fb|instagram|ig|whatsapp_ads|ctwa)$/i;
const GOOGLE_SOURCES = /^(google|adwords|gads|youtube)$/i;
const META_LEAD_SOURCES = /meta|instagram|click-to-whatsapp|facebook/i;
const GOOGLE_LEAD_SOURCES = /google/i;

/** Platforms that brought this lead in (so the event helps that platform's optimisation). */
export function platformsFor(touches: TouchFacts[], leadSourceName?: string | null): AdPlatform[] {
  const out = new Set<AdPlatform>();
  for (const t of touches) {
    if (t.fbclid || (t.utmSource && META_SOURCES.test(t.utmSource.trim()))) out.add('meta');
    if (t.gclid || (t.utmSource && GOOGLE_SOURCES.test(t.utmSource.trim()))) out.add('google');
  }
  if (leadSourceName) {
    if (META_LEAD_SOURCES.test(leadSourceName)) out.add('meta');
    if (GOOGLE_LEAD_SOURCES.test(leadSourceName)) out.add('google');
  }
  return [...out].sort();
}

/** Same id for the same CRM fact, so retries and browser-side events de-duplicate on the platform. */
export function eventIdFor(event: ConversionEvent, refId: string): string {
  return `${event}.${refId}`;
}
