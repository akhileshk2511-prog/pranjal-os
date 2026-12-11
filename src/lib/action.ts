// Server action wrapper: session, permission, validation, org-scoped transaction, audit, cache tags.
// Usage in a 'use server' file:
//   export const createTeam = action(
//     { module: 'users', perm: 'create', input: z.object({ name: z.string() }), audit: { action: 'create', entityType: 'teams' }, tags: (_i, t) => [`team:${t.id}`] },
//     async ({ tx, session, input }) => (await tx.insert(teams).values({ ...input, organisationId: session.orgId }).returning())[0]!,
//   );
import 'server-only';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { requestMeta, requireSession } from '@/lib/auth';
import type { AppModule, DataScope, PermAction, Session } from '@/lib/auth/types';
import { writeAudit, type AuditActionKey, type AuditEntry, type Changes } from '@/lib/audit';
import { ForbiddenError, scopeFor } from '@/lib/rbac';

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export interface ActionContext<I> {
  tx: Tx;
  session: Session;
  input: I;
  /** Widest data scope granted for this module and permission. */
  scope: DataScope;
  /** Add extra audit rows (e.g. per affected record). */
  audit: (e: Omit<AuditEntry, 'orgId' | 'actorId' | 'actorType'>) => Promise<void>;
  /** Override the automatic audit entry's id, summary or changes. */
  setAudit: (patch: { entityId?: string | null; summary?: string; changes?: Changes; meta?: Record<string, unknown> }) => void;
}

export interface ActionConfig<S extends z.ZodType, O> {
  module: AppModule;
  perm: PermAction;
  input: S;
  /** Automatic audit row written after the handler, in the same transaction. */
  audit?: { action: AuditActionKey; entityType: string };
  /** Cache tags to expire with updateTag (read-your-own-writes). */
  tags?: string[] | ((input: z.infer<S>, data: O) => string[]);
}

function entityIdOf(data: unknown): string | null {
  if (data && typeof data === 'object' && 'id' in data && typeof (data as { id: unknown }).id === 'string') {
    return (data as { id: string }).id;
  }
  return null;
}

export function action<S extends z.ZodType, O>(
  config: ActionConfig<S, O>,
  handler: (ctx: ActionContext<z.infer<S>>) => Promise<O>,
): (raw: z.input<S>) => Promise<ActionResult<O>> {
  return async (raw) => {
    const session = await requireSession();
    const scope = scopeFor(session, config.module, config.perm);
    if (!scope) return { ok: false, error: new ForbiddenError(config.module, config.perm).message };

    const parsed = config.input.safeParse(raw);
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error);
      return { ok: false, error: 'Please check the highlighted fields', fieldErrors: flat.fieldErrors as Record<string, string[]> };
    }
    const input = parsed.data as z.infer<S>;
    const meta = await requestMeta();

    try {
      const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
        let patch: Parameters<ActionContext<unknown>['setAudit']>[0] = {};
        const base = { orgId: session.orgId, actorId: session.userId, actorType: 'user' as const, ip: meta.ip, userAgent: meta.userAgent };
        const result = await handler({
          tx,
          session,
          input,
          scope,
          audit: (e) => writeAudit(tx, { ...base, ...e }),
          setAudit: (p) => {
            patch = { ...patch, ...p };
          },
        });
        if (config.audit) {
          await writeAudit(tx, {
            ...base,
            action: config.audit.action,
            entityType: config.audit.entityType,
            entityId: patch.entityId !== undefined ? patch.entityId : entityIdOf(result),
            summary: patch.summary ?? null,
            changes: patch.changes ?? null,
            meta: patch.meta ?? null,
          });
        }
        return result;
      });
      const tags = typeof config.tags === 'function' ? config.tags(input, data) : (config.tags ?? []);
      for (const t of tags) updateTag(t); // tag names per architecture.md section 12 (src/lib/cache/tags.ts)
      return { ok: true, data };
    } catch (err) {
      if (err instanceof ForbiddenError) return { ok: false, error: err.message };
      if (err instanceof ActionError) return { ok: false, error: err.message, ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}) };
      console.error(`[action:${config.module}.${config.perm}]`, err);
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
  };
}

/** Throw inside a handler to return a friendly error (and roll back the transaction). */
export class ActionError extends Error {
  constructor(message: string, public fieldErrors?: Record<string, string[]>) {
    super(message);
    this.name = 'ActionError';
  }
}
