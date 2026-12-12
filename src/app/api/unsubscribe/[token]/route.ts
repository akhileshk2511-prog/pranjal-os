// RFC 8058 one-click unsubscribe (mail providers POST here). GET sends people to the confirm page.
import type { NextRequest } from 'next/server';
import { unsubscribeByToken } from '@/modules/outbound/unsubscribe';

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/unsubscribe/[token]'>): Promise<Response> {
  const { token } = await ctx.params;
  const r = await unsubscribeByToken(token, 'list_unsubscribe');
  return new Response(r.ok ? 'Unsubscribed' : 'Invalid link', { status: r.ok ? 200 : 400 });
}

export async function GET(req: NextRequest, ctx: RouteContext<'/api/unsubscribe/[token]'>): Promise<Response> {
  const { token } = await ctx.params;
  return Response.redirect(new URL(`/u/${token}`, req.url), 303);
}
