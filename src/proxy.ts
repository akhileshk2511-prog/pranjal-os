// Request gate. Staff routes (/app): cheap cookie-presence check; real validation happens in requireSession().
// Public routes: CMS redirects from an in-memory map (see modules/cms/redirects/proxy-map.ts).
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth/constants';
import { lookupRedirect } from '@/modules/cms/redirects/proxy-map';
import { canonicalListingRedirect } from '@/modules/site/listing-path-map';

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    if (!request.cookies.has(SESSION_COOKIE)) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    const headers = new Headers(request.headers);
    headers.set('x-pathname', pathname + search);
    return NextResponse.next({ request: { headers } });
  }
  // M13 portals: signed out visitors go straight to the portal sign in (no page render first).
  if (pathname.startsWith('/portal/') && !pathname.startsWith('/portal/login')) {
    if (!request.cookies.has('pos_portal')) {
      const url = request.nextUrl.clone();
      url.pathname = '/portal/login';
      url.search = `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
    const headers = new Headers(request.headers);
    headers.set('x-pathname', pathname + search);
    return NextResponse.next({ request: { headers } });
  }
  if (pathname !== '/' && (request.method === 'GET' || request.method === 'HEAD')) {
    const hit = await lookupRedirect(pathname);
    if (hit) {
      const target = hit.to.startsWith('https://') ? new URL(hit.to) : new URL(hit.to, request.url);
      if (!target.search && search) target.search = search;
      return NextResponse.redirect(target, hit.code);
    }
    // Old or mistyped listing URLs get a real 308 here, not a client-side redirect from a streamed page.
    const canonical = await canonicalListingRedirect(pathname);
    if (canonical) {
      const target = new URL(canonical, request.url);
      target.search = search;
      return NextResponse.redirect(target, 308);
    }
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next internals, API routes and files with an extension (images, robots.txt ...).
  matcher: ['/((?!_next/|api/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
