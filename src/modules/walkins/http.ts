// Shared bits for the kiosk and door QR route handlers.
import 'server-only';
import { ZodError } from 'zod';
import { RateLimiter } from '@/modules/site/enquiry-rate-limit';
import type { WalkInResult } from './submit';

const g = globalThis as unknown as { __walkinLimits?: { device: RateLimiter; ip: RateLimiter; phone: RateLimiter; otp: RateLimiter; pair: RateLimiter } };
/** Kiosk: 40 per device per 10 min. Door QR: 6 per IP and 3 per phone per 10 min. OTP: 4 per phone. Pairing: 10 per IP. */
export const walkInLimits = (g.__walkinLimits ??= {
  device: new RateLimiter({ name: 'walkin-device', limit: 40, windowMs: 10 * 60_000 }),
  ip: new RateLimiter({ name: 'walkin-ip', limit: 6, windowMs: 10 * 60_000 }),
  phone: new RateLimiter({ name: 'walkin-phone', limit: 3, windowMs: 10 * 60_000 }),
  otp: new RateLimiter({ name: 'walkin-otp', limit: 4, windowMs: 10 * 60_000 }),
  pair: new RateLimiter({ name: 'walkin-pair', limit: 10, windowMs: 10 * 60_000 }),
});

export function clientIp(req: Request): string {
  const f = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = f || req.headers.get('x-real-ip') || '';
  return /^[0-9a-fA-F:.]+$/.test(ip) ? ip : 'unknown';
}

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function errorResponse(e: unknown): Response {
  if (e instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const i of e.issues) {
      const k = String(i.path[0] ?? 'form');
      fieldErrors[k] ??= i.message;
    }
    return json(422, { ok: false, error: 'Please check the highlighted fields', fieldErrors });
  }
  console.error('[walkins] submit failed', e);
  return json(500, { ok: false, error: 'Something went wrong. Please try again or ask at the desk.' });
}

/** What a visitor sees: no lead codes, phone numbers or internal ids. */
export function publicResult(r: WalkInResult) {
  return {
    ok: true as const,
    data: {
      agentName: r.agent?.name ?? null,
      label: r.label,
      returning: r.revisit.isRevisit,
      matches: r.matches,
      whatsappSent: r.whatsappSent,
      ms: r.ms.total,
    },
  };
}
export type PublicWalkInResult = ReturnType<typeof publicResult>['data'];
