// GET /api/wa/PP-R-1042: logs the WhatsApp tap, then redirects to wa.me with a prefilled message.
import { NextResponse, type NextRequest } from 'next/server';
import { handleListingClick } from '@/modules/site/enquiry-clicks';

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/wa/[code]'>): Promise<Response> {
  const { code } = await ctx.params;
  if (!/^PP-[A-Z]-\d+$/i.test(code)) return new NextResponse('Not found', { status: 404 });
  const target = await handleListingClick(code, 'whatsapp_click');
  if (!target) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(null, { status: 302, headers: { Location: target.url, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
