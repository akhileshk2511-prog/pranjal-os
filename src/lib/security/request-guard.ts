// Guards for route handlers that act on a signed-in user's cookie (server actions get this from Next already).
// Session cookies are SameSite=Lax, which stops most cross-site posts; this adds an explicit same-origin check
// (defence in depth) and a body size cap that is checked before the body is read.

/** Allowed origins: the request's own host plus NEXT_PUBLIC_SITE_URL and APP_ALLOWED_ORIGINS (comma separated). */
function allowedOrigins(req: Request): Set<string> {
  const out = new Set<string>();
  try {
    out.add(new URL(req.url).origin);
  } catch {
    /* ignore */
  }
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') ?? (req.url.startsWith('https:') ? 'https' : 'http');
  if (host) out.add(`${proto}://${host}`);
  for (const raw of [process.env.NEXT_PUBLIC_SITE_URL, ...(process.env.APP_ALLOWED_ORIGINS ?? '').split(',')]) {
    if (!raw?.trim()) continue;
    try {
      out.add(new URL(raw.trim()).origin);
    } catch {
      /* ignore bad entries */
    }
  }
  return out;
}

/**
 * True when a state-changing request comes from our own pages. Browsers send Sec-Fetch-Site and Origin on POST;
 * a request with neither (curl, server to server) is allowed, because it cannot carry a victim's cookies by itself.
 */
export function isSameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  if (origin === 'null') return false;
  return allowedOrigins(req).has(origin);
}

/** Returns a 403 response for cross-site requests, or null to continue. */
export function rejectCrossSite(req: Request): Response | null {
  if (isSameOrigin(req)) return null;
  return Response.json({ error: 'Cross-site request refused' }, { status: 403 });
}

/** Returns a 413 response when Content-Length says the body is bigger than maxBytes, or null to continue. */
export function rejectLargeBody(req: Request, maxBytes: number): Response | null {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(len) && len > maxBytes) return Response.json({ error: `Request too large (max ${Math.round(maxBytes / 1024 / 1024)} MB)` }, { status: 413 });
  return null;
}

/** Both checks for cookie-authenticated uploads and mutations. */
export function guardMutation(req: Request, maxBytes: number): Response | null {
  return rejectCrossSite(req) ?? rejectLargeBody(req, maxBytes);
}

export const MB = 1024 * 1024;
