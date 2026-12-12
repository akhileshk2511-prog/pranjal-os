'use server';
// Tenant/buyer portal server actions. Session first, then the plain ops in ops.ts.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePortalSession } from '@/modules/portal/auth';
import { answerRenewalFor, PortalError, raiseRepairFor, type RaiseRepairInput } from './ops';

type Result<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

function fail(e: unknown): { ok: false; error: string; fieldErrors?: Record<string, string[]> } {
  if (e instanceof z.ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const i of e.issues) (fieldErrors[String(i.path[0] ?? 'form')] ??= []).push(i.message);
    return { ok: false, error: e.issues[0]?.message ?? 'Please check the form', fieldErrors };
  }
  if (e instanceof PortalError) return { ok: false, error: e.message };
  console.error('[portal:tenant]', e);
  return { ok: false, error: 'Something went wrong. Please try again.' };
}

export async function raiseRepair(input: RaiseRepairInput): Promise<Result<{ id: string; ref: string }>> {
  const s = await requirePortalSession(['tenant', 'buyer']);
  try {
    const data = await raiseRepairFor(s, input);
    revalidatePath('/portal/tenant/repairs');
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function answerRenewal(leaseId: string, answer: 'renew' | 'move_out', note?: string): Promise<Result<{ renewalStatus: string }>> {
  const s = await requirePortalSession(['tenant', 'buyer']);
  try {
    const parsed = z.object({ leaseId: z.uuid(), answer: z.enum(['renew', 'move_out']), note: z.string().max(500).optional() }).parse({ leaseId, answer, note });
    const data = await answerRenewalFor(s, parsed.leaseId, parsed.answer, parsed.note);
    revalidatePath('/portal/tenant');
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}
