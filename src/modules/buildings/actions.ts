'use server';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { action, ActionError } from '@/lib/action';
import { buildings } from '@/db/schema';
import type { Tx } from '@/db/client';
import { slugify } from '@/lib/slug';
import { buildingDetail as loadDetail, type BuildingDetail } from './queries';
import { buildingInput, buildingUpdate, idInput } from './schema';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';

async function uniqueSlug(tx: Tx, name: string, exceptId?: string): Promise<string> {
  const base = slugify(name) || 'building';
  for (let n = 0; n < 50; n++) {
    const slug = n === 0 ? base : `${base}-${n + 1}`;
    const [hit] = await tx
      .select({ id: buildings.id })
      .from(buildings)
      .where(and(eq(buildings.slug, slug), isNull(buildings.deletedAt), exceptId ? ne(buildings.id, exceptId) : undefined))
      .limit(1);
    if (!hit) return slug;
  }
  throw new ActionError('Could not create a unique web address for this building');
}

export const createBuilding = action(
  { module: 'buildings', perm: 'create', input: buildingInput, audit: { action: 'create', entityType: 'buildings' }, tags: ['buildings'] },
  async ({ tx, session, input, setAudit }) => {
    const slug = await uniqueSlug(tx, input.name);
    const [row] = await tx
      .insert(buildings)
      .values({ ...input, slug, organisationId: session.orgId, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: buildings.id, slug: buildings.slug });
    setAudit({ summary: `Added building ${input.name}` });
    return row!;
  },
);

export const updateBuilding = action(
  { module: 'buildings', perm: 'edit', input: buildingUpdate, audit: { action: 'update', entityType: 'buildings' }, tags: (i) => ['buildings', `building:${i.id}`] },
  async ({ tx, session, input, scope, setAudit }) => {
    const { id, ...rest } = input;
    const [before] = await tx.select().from(buildings).where(and(eq(buildings.id, id), isNull(buildings.deletedAt)));
    if (!before) throw new ActionError('This building no longer exists');
    if (scope === 'own' && before.createdBy !== session.userId) throw new ActionError('You can only edit buildings you added');
    const slug = before.name === rest.name ? before.slug : await uniqueSlug(tx, rest.name, id);
    await tx.update(buildings).set({ ...rest, slug, updatedBy: session.userId }).where(eq(buildings.id, id));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(rest)) {
      const old = (before as Record<string, unknown>)[k];
      if (JSON.stringify(old ?? null) !== JSON.stringify(v ?? null)) changes[k] = { from: old ?? null, to: v ?? null };
    }
    setAudit({ entityId: id, summary: `Edited building ${rest.name}`, changes });
    return { id, slug };
  },
);

export const deleteBuilding = action(
  { module: 'buildings', perm: 'delete', input: idInput, audit: { action: 'delete', entityType: 'buildings' }, tags: ['buildings'] },
  async ({ tx, session, input, setAudit }) => {
    const [inUse] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from listings where building_id = ${input.id} and deleted_at is null and status in ('available','on_hold','under_offer')`);
    if ((inUse?.n ?? 0) > 0) throw new ActionError('This building has live listings. Take them off the market first.');
    const [row] = await tx.update(buildings).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(buildings.id, input.id)).returning({ name: buildings.name });
    setAudit({ entityId: input.id, summary: `Deleted building ${row?.name ?? ''}` });
    return { id: input.id };
  },
);

export const restoreBuilding = action(
  { module: 'buildings', perm: 'delete', input: idInput, audit: { action: 'restore', entityType: 'buildings' }, tags: ['buildings'] },
  async ({ tx, session, input }) => {
    await tx.update(buildings).set({ deletedAt: null, updatedBy: session.userId }).where(eq(buildings.id, input.id));
    return { id: input.id };
  },
);

/** Lazy tab data for the building panel. */
export async function fetchBuildingDetail(id: string): Promise<BuildingDetail | null> {
  const parsed = idInput.safeParse({ id });
  if (!parsed.success) return null;
  const session = await requireSession();
  if (!can(session, 'buildings', 'view')) return null;
  return loadDetail(session, parsed.data.id);
}
