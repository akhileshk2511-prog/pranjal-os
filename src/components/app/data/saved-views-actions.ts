'use server';
// Saved views for any list. Personal by default; directors and managers can share with the team.
import { and, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { savedViews } from '@/db/schema';
import { requireSession } from '@/lib/auth';
import type { SavedViewRow, ViewDefinition } from './types';

const moduleKey = z.string().min(2).max(40).regex(/^[a-z_]+$/);

export async function listSavedViews(module: string): Promise<SavedViewRow[]> {
  const mod = moduleKey.parse(module);
  const s = await requireSession();
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = await tx
      .select()
      .from(savedViews)
      .where(and(eq(savedViews.module, mod), isNull(savedViews.deletedAt), or(eq(savedViews.ownerUserId, s.userId), eq(savedViews.isShared, true))))
      .orderBy(savedViews.position, savedViews.name);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      isShared: r.isShared,
      isTeamDefault: r.isTeamDefault,
      mine: r.ownerUserId === s.userId,
      definition: r.definition as ViewDefinition,
    }));
  });
}

const saveInput = z.object({
  module: moduleKey,
  name: z.string().trim().min(1, 'Name the view').max(60),
  share: z.boolean().default(false),
  definition: z.object({
    filters: z.record(z.string(), z.unknown()),
    sort: z.array(z.object({ field: z.string(), dir: z.enum(['asc', 'desc']) })).optional(),
    columns: z.array(z.string()).optional(),
    q: z.string().optional(),
  }),
});

export async function saveView(raw: z.input<typeof saveInput>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = saveInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Name the view' };
  const s = await requireSession();
  const share = parsed.data.share && ['director', 'sales_manager', 'super_admin'].includes(s.roleKey);
  const id = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const [row] = await tx
      .insert(savedViews)
      .values({
        organisationId: s.orgId,
        module: parsed.data.module,
        name: parsed.data.name,
        ownerUserId: s.userId,
        isShared: share,
        definition: parsed.data.definition as ViewDefinition as never,
        createdBy: s.userId,
      })
      .returning({ id: savedViews.id });
    return row!.id;
  });
  return { ok: true, id };
}

export async function deleteView(id: string): Promise<{ ok: boolean }> {
  const viewId = z.uuid().parse(id);
  const s = await requireSession();
  await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) =>
    tx.update(savedViews).set({ deletedAt: new Date(), updatedBy: s.userId }).where(and(eq(savedViews.id, viewId), eq(savedViews.ownerUserId, s.userId))),
  );
  return { ok: true };
}
