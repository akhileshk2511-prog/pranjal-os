'use client';
// Sends the open beacon once, and a photo_view beacon the first time each photo is half on screen.
import * as React from 'react';

function beacon(code: string, body: Record<string, unknown>) {
  const data = JSON.stringify(body);
  const url = `/api/track/${code}`;
  if (navigator.sendBeacon?.(url, new Blob([data], { type: 'application/json' }))) return;
  void fetch(url, { method: 'POST', body: data, keepalive: true, headers: { 'content-type': 'application/json' } });
}

export function ShareBeacon({ code }: { code: string }) {
  React.useEffect(() => {
    const key = `share-open:${code}`;
    // One open per tab session; a reload is not a new open.
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    beacon(code, { event: 'open' });
  }, [code]);

  React.useEffect(() => {
    const seen = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = Number((e.target as HTMLElement).dataset.photoIndex);
          if (Number.isNaN(i) || seen.has(i)) continue;
          seen.add(i);
          beacon(code, { event: 'photo_view', photoIndex: i });
        }
      },
      { threshold: 0.5 },
    );
    document.querySelectorAll('[data-photo-index]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [code]);
  return null;
}

export function TrackedCta({ code, event, href, className, children }: { code: string; event: 'cta_click' | 'map_open'; href: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={href} className={className} onClick={() => beacon(code, { event })}>
      {children}
    </a>
  );
}
