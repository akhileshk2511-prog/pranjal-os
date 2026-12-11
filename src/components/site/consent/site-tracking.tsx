'use client';
import Link from 'next/link';
// Mount once in the public site layout: <SiteTracking />. Records first and last marketing touch,
// shows the cookie choice (essential only by default) and applies consent to the tag loaders.
import * as React from 'react';
import { applyConsent } from '@/lib/tracking/pixels';
import {
  CONSENT_COOKIE, CONSENT_VERSION, decodeConsent, encodeConsent, encodeTouch, FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE,
  TOUCH_MAX_AGE_DAYS, touchFromLocation, type ConsentState,
} from '@/lib/tracking/touch';

function readCookie(name: string): string | undefined {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m?.[1];
}
function writeCookie(name: string, value: string, days: number): void {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${value}; Path=/; Max-Age=${days * 86400}; SameSite=Lax${secure}`;
}

export function SiteTracking() {
  const [show, setShow] = React.useState(false);

  React.useEffect(() => {
    const t = touchFromLocation(location.href, document.referrer);
    if (t) {
      const enc = encodeTouch(t);
      if (!readCookie(FIRST_TOUCH_COOKIE)) writeCookie(FIRST_TOUCH_COOKIE, enc, TOUCH_MAX_AGE_DAYS);
      writeCookie(LAST_TOUCH_COOKIE, enc, TOUCH_MAX_AGE_DAYS);
    }
    const c = decodeConsent(readCookie(CONSENT_COOKIE));
    if (c && c.version === CONSENT_VERSION) applyConsent(c);
    else {
      // Show after first paint so it never competes with the LCP image.
      const id = window.setTimeout(() => setShow(true), 1200);
      return () => window.clearTimeout(id);
    }
  }, []);

  const choose = (c: Omit<ConsentState, 'version'>) => {
    const state = { ...c, version: CONSENT_VERSION };
    writeCookie(CONSENT_COOKIE, encodeConsent(state), 180);
    applyConsent(state);
    setShow(false);
  };

  if (!show) return null;
  return <ConsentBanner onChoose={choose} />;
}

function ConsentBanner({ onChoose }: { onChoose: (c: { analytics: boolean; marketing: boolean }) => void }) {
  const [custom, setCustom] = React.useState(false);
  const [analytics, setAnalytics] = React.useState(false);
  const [marketing, setMarketing] = React.useState(false);
  return (
    <div
      role="region"
      aria-label="Cookie choices"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-xl border border-line bg-white p-4 text-sm text-ink shadow-lg md:bottom-5"
    >
      <p>
        We use essential cookies to run this site and remember where you came from when you enquire. With your permission we also use
        analytics and ad measurement. <Link className="text-brand-700 underline" href="/legal/cookies" prefetch={false}>Cookie policy</Link>
      </p>
      {custom && (
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked disabled className="size-4" /> Essential (always on)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="size-4" /> Analytics
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="size-4" /> Ad measurement
          </label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => onChoose({ analytics: false, marketing: false })} className="min-h-11 rounded-lg border border-line px-4 font-medium hover:bg-neutral-50">
          Essential only
        </button>
        {custom ? (
          <button type="button" onClick={() => onChoose({ analytics, marketing })} className="min-h-11 rounded-lg border border-line px-4 font-medium hover:bg-neutral-50">
            Save choices
          </button>
        ) : (
          <button type="button" onClick={() => setCustom(true)} className="min-h-11 rounded-lg border border-line px-4 font-medium hover:bg-neutral-50">
            Choose
          </button>
        )}
        <button type="button" onClick={() => onChoose({ analytics: true, marketing: true })} className="min-h-11 rounded-lg bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">
          Allow all
        </button>
      </div>
    </div>
  );
}
