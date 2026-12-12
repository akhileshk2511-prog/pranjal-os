// POST /api/kiosk/walk-ins: a paired kiosk submits a visitor (also replayed by the kiosk offline queue).
// Auth: httpOnly kiosk cookie. The kiosk principal can only create walk-ins.
import type { NextRequest } from 'next/server';
import { authenticateKioskToken } from '@/modules/walkins/kiosk-auth';
import { KIOSK_COOKIE, kioskCan } from '@/modules/walkins/kiosk-token';
import { clientIp, errorResponse, json, publicResult, walkInLimits } from '@/modules/walkins/http';
import { submitWalkIn } from '@/modules/walkins/submit';

export async function POST(req: NextRequest): Promise<Response> {
  const kiosk = await authenticateKioskToken(req.cookies.get(KIOSK_COOKIE)?.value);
  if (!kiosk) return json(401, { ok: false, error: 'This kiosk is not paired. Ask the front desk.', code: 'unpaired' });
  if (!kioskCan('walk_ins', 'create')) return json(403, { ok: false, error: 'Not allowed' });
  if (!(await walkInLimits.device.take(kiosk.keyId))) return json(429, { ok: false, error: 'Too many check-ins at once. Please ask at the desk.' });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: 'Bad request' });
  }
  const input = { ...((body ?? {}) as Record<string, unknown>) };
  delete input.agentUserId; // only the desk may pick an agent
  try {
    const r = await submitWalkIn(
      { orgId: kiosk.orgId, mode: 'kiosk', branchId: kiosk.branchId, actor: { type: 'kiosk', keyId: kiosk.keyId }, ip: clientIp(req), userAgent: req.headers.get('user-agent') },
      input as Parameters<typeof submitWalkIn>[1],
    );
    return json(200, publicResult(r));
  } catch (e) {
    return errorResponse(e);
  }
}
