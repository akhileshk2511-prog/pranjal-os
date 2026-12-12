// POST /api/kiosk/pair { code }: exchanges a director's pairing code for the kiosk device cookie.
import type { NextRequest } from 'next/server';
import { clientIp, json, walkInLimits } from '@/modules/walkins/http';
import { pairDevice, setKioskCookie } from '@/modules/walkins/kiosk-auth';

export async function POST(req: NextRequest): Promise<Response> {
  if (!(await walkInLimits.pair.take(clientIp(req)))) return json(429, { ok: false, error: 'Too many tries. Please wait a few minutes.' });
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  const r = await pairDevice(typeof body.code === 'string' ? body.code : '');
  if (!r.ok) return json(422, { ok: false, error: r.error });
  await setKioskCookie(r.token);
  return json(200, { ok: true, name: r.principal.name });
}
