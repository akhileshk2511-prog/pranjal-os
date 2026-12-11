// Self-service mutations (own profile, availability, password). Every signed-in user may change their own row,
// whatever their role, so these skip the module permission check but are hard scoped to session.userId.
import 'server-only';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { requestMeta, requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { writeAudit, type Changes } from '@/lib/audit';
import { ActionError, type ActionResult } from '@/lib/action';

export function selfAction<S extends z.ZodType, O>(
  input: S,
  handler: (ctx: { tx: Tx; session: Session; input: z.infer<S> }) => Promise<{ data: O; changes?: Changes; summary?: string }>,
): (raw: z.input<S>) => Promise<ActionResult<O>> {
  return async (raw) => {
    const session = await requireSession();
    const parsed = input.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'Please check the highlighted fields', fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]> };
    }
    const meta = await requestMeta();
    try {
      const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
        const res = await handler({ tx, session, input: parsed.data as z.infer<S> });
        await writeAudit(tx, {
          orgId: session.orgId,
          actorId: session.userId,
          action: 'update',
          entityType: 'users',
          entityId: session.userId,
          summary: res.summary ?? 'Updated own profile',
          changes: res.changes ?? null,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return res.data;
      });
      return { ok: true, data };
    } catch (err) {
      if (err instanceof ActionError) return { ok: false, error: err.message, ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}) };
      console.error('[selfAction]', err);
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
  };
}
