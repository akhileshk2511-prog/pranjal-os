// Consent-aware Meta Pixel and GA4 loaders. Mocks by default: they only log in development.
// Real tags load only with LIVE_MODE (NEXT_PUBLIC_LIVE_MODE=true) and the ids set, and only after consent.
import type { ConsentState } from './touch';

export interface PixelConfig {
  live: boolean;
  metaPixelId?: string;
  ga4Id?: string;
}

export function pixelConfig(): PixelConfig {
  return {
    live: process.env.NEXT_PUBLIC_LIVE_MODE === 'true',
    metaPixelId: process.env.NEXT_PUBLIC_META_PIXEL_ID,
    ga4Id: process.env.NEXT_PUBLIC_GA4_ID,
  };
}

function inject(src: string, id: string): void {
  if (document.getElementById(id)) return;
  const s = document.createElement('script');
  s.id = id;
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Applies consent: loads analytics (GA4) and marketing (Meta Pixel) tags once allowed. Idempotent. */
export function applyConsent(consent: ConsentState, cfg: PixelConfig = pixelConfig()): void {
  if (typeof window === 'undefined') return;
  if (!cfg.live) {
    if (process.env.NODE_ENV !== 'production') {
      console.debug('[tracking mock] consent', consent, consent.analytics ? 'GA4 would load' : 'GA4 off', consent.marketing ? 'Meta Pixel would load' : 'Pixel off');
    }
    return;
  }
  if (consent.analytics && cfg.ga4Id) inject(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cfg.ga4Id)}`, 'pp-ga4');
  if (consent.marketing && cfg.metaPixelId) inject('https://connect.facebook.net/en_US/fbevents.js', 'pp-meta-pixel');
}

/** Fires a conversion event (mock logs). Call after a successful enquiry. */
export function trackEvent(name: 'Lead' | 'Contact' | 'Schedule', data: Record<string, unknown>, consent: ConsentState | null): void {
  if (typeof window === 'undefined') return;
  const cfg = pixelConfig();
  if (!cfg.live) {
    if (process.env.NODE_ENV !== 'production') console.debug('[tracking mock] event', name, data, consent);
    return;
  }
  const w = window as unknown as { fbq?: (...a: unknown[]) => void; gtag?: (...a: unknown[]) => void };
  if (consent?.marketing) w.fbq?.('track', name, data);
  if (consent?.analytics) w.gtag?.('event', name === 'Lead' ? 'generate_lead' : name.toLowerCase(), data);
}
