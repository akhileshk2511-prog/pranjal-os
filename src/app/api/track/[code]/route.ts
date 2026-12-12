// POST /api/track/Ab12Cd34Ef { event: 'open' | 'photo_view' ... }: beacon from the shared listing page.
// Always answers 204 so the page never shows an error; unknown codes are ignored.
import type { NextRequest } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { trackInput } from '@/modules/shares/schema';
import { CODE_RE, recordLinkEvent } from '@/modules/shares/track';

const NO_CONTENT = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest, ctx: RouteContext<'/api/track/[code]'>): Promise<Response> {
  const { code } = await ctx.params;
  if (!CODE_RE.test(code)) return NO_CONTENT();
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? req.headers.get('x-real-ip') ?? null;
  if (!(await rateLimit(`track:${ip ?? 'anon'}:${code}`, 120, 60_000)).ok) return NO_CONTENT();
  let raw: unknown;
  try {
    raw = JSON.parse(await req.text());
  } catch {
    return NO_CONTENT();
  }
  const parsed = trackInput.safeParse(raw);
  if (!parsed.success) return NO_CONTENT();
  const { event, ...meta } = parsed.data;
  const ua = req.headers.get('user-agent');
  // Link-preview fetchers (WhatsApp, Facebook, Slack) do not run scripts, but skip obvious bots anyway.
  if (ua && /bot|crawler|spider|facebookexternalhit|WhatsApp\//i.test(ua)) return NO_CONTENT();
  await recordLinkEvent(code, event, meta, { ip, userAgent: ua }).catch((e) => console.error('[track]', e));
  return NO_CONTENT();
}
