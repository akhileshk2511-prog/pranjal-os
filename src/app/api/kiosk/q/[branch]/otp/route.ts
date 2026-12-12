// POST /api/kiosk/q/aw/otp { phone }: sends a 6 digit code (mock unless LIVE_MODE=true and an SMS provider is set).
import type { NextRequest } from 'next/server';
import { isIndianMobile, phoneKey } from '@/modules/leads/capture-schema';
import { siteOrgId } from '@/modules/site/org';
import { clientIp, json, walkInLimits } from '@/modules/walkins/http';
import { branchByCode } from '@/modules/walkins/kiosk-auth';
import { qrOtpEnabled, requestVisitorOtp } from '@/modules/walkins/otp';

export async function POST(req: NextRequest, ctx: RouteContext<'/api/kiosk/q/[branch]/otp'>): Promise<Response> {
  if (!qrOtpEnabled()) return json(404, { ok: false, error: 'Not enabled' });
  const { branch: code } = await ctx.params;
  const orgId = await siteOrgId();
  if (!(await branchByCode(orgId, code))) return json(404, { ok: false, error: 'Unknown office' });
  const body = (await req.json().catch(() => ({}))) as { phone?: unknown };
  const phone = typeof body.phone === 'string' ? body.phone : '';
  if (!isIndianMobile(phone)) return json(422, { ok: false, error: 'Please enter a 10 digit mobile number', fieldErrors: { phone: 'Invalid number' } });
  if (!(await walkInLimits.ip.take(`otp:${clientIp(req)}`)) || !(await walkInLimits.otp.take(phoneKey(phone)!))) return json(429, { ok: false, error: 'Too many codes. Please wait a few minutes.' });
  const r = await requestVisitorOtp(orgId, phone);
  return json(200, { ok: r.ok, devCode: r.devCode });
}
