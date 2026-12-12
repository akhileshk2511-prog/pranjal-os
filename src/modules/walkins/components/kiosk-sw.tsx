'use client';
import * as React from 'react';

/** Registers the kiosk service worker (scope /kiosk) so a reload while offline still opens the check-in form. */
export function KioskServiceWorker() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/kiosk-sw.js', { scope: '/kiosk' }).catch(() => {});
  }, []);
  return null;
}
