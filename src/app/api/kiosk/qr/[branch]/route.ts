// GET /api/kiosk/qr/aw: SVG QR code for the door poster, pointing at /kiosk/q/aw on this host. Rendered on the
// server with the qrcode package; no third party QR service sees the URL.
import type { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { siteOrgId } from '@/modules/site/org';
import { branchByCode } from '@/modules/walkins/kiosk-auth';

export async function GET(req: NextRequest, ctx: RouteContext<'/api/kiosk/qr/[branch]'>): Promise<Response> {
  const { branch: code } = await ctx.params;
  const branch = await branchByCode(await siteOrgId(), code);
  if (!branch) return new Response('Not found', { status: 404 });
  const url = new URL(`/kiosk/q/${branch.code.toLowerCase()}`, req.nextUrl.origin).toString();
  const svg = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#0B1A2E', light: '#FFFFFF' } });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' } });
}
