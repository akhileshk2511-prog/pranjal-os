'use server';
// Partner portal server actions.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePortalSession } from '@/modules/portal/auth';
import { rateLimit } from '@/lib/rate-limit';
import { registerClientFor, type RegisterClientInput, type RegisterResult } from './register';

type Result<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export async function registerClient(input: RegisterClientInput): Promise<Result<RegisterResult>> {
  const s = await requirePortalSession('partner');
  if (!(await rateLimit(`partner-register:${s.portalUserId}`, 30, 60 * 60_000)).ok) return { ok: false, error: 'Too many registrations in an hour. Please try again later.' };
  try {
    const data = await registerClientFor(s, input);
    revalidatePath('/portal/partner/clients');
    return { ok: true, data };
  } catch (e) {
    if (e instanceof z.ZodError) {
      const fieldErrors: Record<string, string[]> = {};
      for (const i of e.issues) (fieldErrors[String(i.path[0] ?? 'form')] ??= []).push(i.message);
      return { ok: false, error: e.issues[0]?.message ?? 'Please check the form', fieldErrors };
    }
    const msg = e instanceof Error && /paused|not shared|Invalid phone/.test(e.message) ? e.message : 'Could not register this client. Please try again.';
    if (msg.startsWith('Could not')) console.error('[portal:partner]', e);
    return { ok: false, error: msg };
  }
}
