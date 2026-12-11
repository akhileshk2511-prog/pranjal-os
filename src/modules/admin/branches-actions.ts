'use server';
import { and, count, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { branches, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { diff } from '@/lib/audit';
import { branchInput, idInput } from './branches-schema';

async function assertCodeFree(tx: Tx, code: string, exceptId?: string) {
  const conds = [eq(branches.code, code), isNull(branches.deletedAt)];
  if (exceptId) conds.push(ne(branches.id, exceptId));
  const [hit] = await tx.select({ id: branches.id }).from(branches).where(and(...conds)).limit(1);
  if (hit) throw new ActionError('That branch code is already used', { code: ['That branch code is already used'] });
}

export const saveBranch = action(
  { module: 'settings', perm: 'edit', input: branchInput },
  async ({ tx, session, input, audit }) => {
    const values = { name: input.name, code: input.code, address: input.address ?? null, phone: input.phone ?? null, isHeadOffice: input.isHeadOffice };
    await assertCodeFree(tx, input.code, input.id);
    if (input.isHeadOffice) {
      await tx.update(branches).set({ isHeadOffice: false, updatedBy: session.userId }).where(eq(branches.isHeadOffice, true));
    }
    if (input.id) {
      const [before] = await tx.select().from(branches).where(and(eq(branches.id, input.id), isNull(branches.deletedAt))).limit(1);
      if (!before) throw new ActionError('Branch not found');
      const [row] = await tx.update(branches).set({ ...values, updatedBy: session.userId }).where(eq(branches.id, input.id)).returning({ id: branches.id });
      await audit({ action: 'update', entityType: 'branches', entityId: row!.id, summary: `Updated branch ${values.name}`, changes: diff(before, values) });
      return row!;
    }
    const [row] = await tx
      .insert(branches)
      .values({ ...values, organisationId: session.orgId, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: branches.id });
    await audit({ action: 'create', entityType: 'branches', entityId: row!.id, summary: `Created branch ${values.name}`, changes: diff(null, values) });
    return row!;
  },
);

/** Soft delete (or restore, for the undo toast). Blocked while people are still assigned to the branch. */
export const setBranchDeleted = action(
  { module: 'settings', perm: 'delete', input: idInput.extend({ deleted: z.boolean() }) },
  async ({ tx, session, input, audit }) => {
    if (input.deleted) {
      const [c] = await tx.select({ n: count() }).from(users).where(and(eq(users.branchId, input.id), isNull(users.deletedAt)));
      if (Number(c?.n ?? 0) > 0) throw new ActionError('Move the people in this branch to another branch first');
    }
    const [row] = await tx
      .update(branches)
      .set({ deletedAt: input.deleted ? new Date() : null, updatedBy: session.userId })
      .where(eq(branches.id, input.id))
      .returning({ id: branches.id, name: branches.name });
    if (!row) throw new ActionError('Branch not found');
    await audit({ action: input.deleted ? 'delete' : 'restore', entityType: 'branches', entityId: row.id, summary: `${input.deleted ? 'Deleted' : 'Restored'} branch ${row.name}` });
    return { id: row.id };
  },
);
