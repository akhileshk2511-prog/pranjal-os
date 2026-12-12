// POST /api/kiosk/q/aw: the door QR form on the visitor's own phone. Public: honeypot, per IP and per phone
// limits, optional phone OTP (WALKIN_QR_OTP=on).
import type { NextRequest } from 'next/server';
import { phoneKey } from '@/modules/leads/capture-schema';
import { siteOrgId } from '@/modules/site/org';
import { clientIp, errorResponse, json, publicResult, walkInLimits } from '@/modules/walkins/http';
import { branchByCode } from '@/modules/walkins/kiosk-auth';
import { qrOtpEnabled, verifyVisitorOtp } from '@/modules/walkins/otp';
import { submitWalkIn } from '@/modules/walkins/submit';

export async function POST(req: NextRequest, ctx: RouteContext<'/api/kiosk/q/[branch]'>): Promise<Response> {
  const { branch: code } = await ctx.params;
  const orgId = await siteOrgId();
  const branch = await branchByCode(orgId, code);
  if (!branch) return json(404, { ok: false, error: 'Unknown office' });
  let body: Record<string, unknown>;
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: 'Bad request' });
  }
  const { website, otp, ...input } = body;
  delete input.agentUserId; // only the desk may pick an agent
  if (typeof website === 'string' && website) return json(200, { ok: true, data: { agentName: null, label: '', returning: false, matches: [], whatsappSent: false, ms: 0 } });
  const key = phoneKey(String(input.phone ?? '')) ?? 'invalid';
  if (!(await walkInLimits.ip.take(clientIp(req))) || !(await walkInLimits.phone.take(key))) {
    return json(429, { ok: false, error: 'Too many check-ins from this phone. Please ask at the desk.' });
  }
  let otpVerified = false;
  if (qrOtpEnabled()) {
    otpVerified = await verifyVisitorOtp(orgId, String(input.phone ?? ''), String(otp ?? ''));
    if (!otpVerified) return json(422, { ok: false, error: 'That code did not match. Check the SMS and try again.', fieldErrors: { otp: 'Wrong or expired code' } });
  }
  try {
    const r = await submitWalkIn(
      { orgId, mode: 'qr', branchId: branch.id, actor: { type: 'public' }, otpVerified, ip: clientIp(req), userAgent: req.headers.get('user-agent') },
      input as Parameters<typeof submitWalkIn>[1],
    );
    return json(200, publicResult(r));
  } catch (e) {
    return errorResponse(e);
  }
}
