// Security headers for every response (wired in next.config.ts). Pure: no Next or Node imports, so the config can
// load it. The CSP is static (no per-request nonce) so pages stay statically prerendered and cacheable; inline
// scripts are needed by Next's streaming bootstrap, hence 'unsafe-inline' for script-src. Everything else is locked
// to this origin plus the few third parties the product uses (analytics pixels after consent, map tiles, YouTube
// thumbnails). Set CSP_REPORT_ONLY=true to trial changes without blocking.

export interface HeaderEnv {
  NODE_ENV?: string;
  NEXT_PUBLIC_MAP_TILE_URL?: string;
  CSP_REPORT_ONLY?: string;
  CSP_EXTRA_CONNECT?: string;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.replace(/\{[a-z]\}/g, '0')).origin;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(env: HeaderEnv = {}): string {
  const dev = env.NODE_ENV !== 'production';
  const tiles = originOf(env.NEXT_PUBLIC_MAP_TILE_URL) ?? 'https://tile.openstreetmap.org';
  const analytics = ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://connect.facebook.net', 'https://www.facebook.com'];
  const extra = (env.CSP_EXTRA_CONNECT ?? '').split(/[\s,]+/).filter((x) => /^https:\/\/[a-z0-9.*-]+$/i.test(x));
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), 'https://www.googletagmanager.com', 'https://connect.facebook.net'],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", tiles, ...analytics, ...extra, ...(dev ? ['ws:', 'wss:'] : [])],
    'media-src': ["'self'", 'blob:'],
    'worker-src': ["'self'", 'blob:'],
    'child-src': ["'self'", 'blob:'],
    'frame-src': ["'self'", 'https://www.youtube-nocookie.com'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
  };
  const out = Object.entries(directives).map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`);
  if (!dev) out.push('upgrade-insecure-requests');
  return out.join('; ');
}

export function securityHeaders(env: HeaderEnv = {}): { key: string; value: string }[] {
  const prod = env.NODE_ENV === 'production';
  return [
    { key: env.CSP_REPORT_ONLY === 'true' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', value: contentSecurityPolicy(env) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Camera and location are used by the kiosk, inspections and visit check-in; nothing else needs devices.
    { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=(self), payment=(), usb=(), interest-cohort=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    ...(prod ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }] : []),
  ];
}
