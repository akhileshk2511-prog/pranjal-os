// GET /api/track/email/{code}            open pixel (1x1 GIF)
// GET /api/track/email/{code}?u=..&s=..  click redirect; the signature stops this being an open redirect.
import type { NextRequest } from 'next/server';
import { verifyClick } from '@/modules/outbound/signing';
import { CODE_RE, recordEmailEvent } from '@/modules/shares/track';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function GET(req: NextRequest, ctx: RouteContext<'/api/track/email/[code]'>): Promise<Response> {
  const { code } = await ctx.params;
  const u = req.nextUrl.searchParams.get('u');
  const s = req.nextUrl.searchParams.get('s');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  const ua = req.headers.get('user-agent');
  if (u && s) {
    if (!CODE_RE.test(code) || !verifyClick(code, u, s) || !/^https?:\/\//.test(u)) return new Response('Not found', { status: 404 });
    await recordEmailEvent(code, 'cta_click', { ip, userAgent: ua }).catch((e) => console.error('[track email]', e));
    return new Response(null, { status: 302, headers: { Location: u, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  }
  if (CODE_RE.test(code)) await recordEmailEvent(code, 'open', { ip, userAgent: ua }).catch((e) => console.error('[track email]', e));
  return new Response(GIF, { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' } });
}
