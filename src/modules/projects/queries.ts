// Reads for /app/projects and the inventory grid. Expired holds are released on read so the grid is never stale,
// even if the expiry job has not run yet.
import 'server-only';
import { after } from 'next/server';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { developers, floors, microMarkets, projects, towers, units, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { publishUnitChanges, releaseExpiredHolds } from '@/modules/inventory/core';
import { UNIT_STATUSES, type UnitStatus } from '@/modules/inventory/service';
import type { InventoryDTO, ProjectRow } from './types';

const emptyCounts = (): Record<UnitStatus, number> => Object.fromEntries(UNIT_STATUSES.map((s) => [s, 0])) as Record<UnitStatus, number>;

export async function listProjects(session: Session): Promise<ProjectRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: projects.id,
        name: projects.name,
        slug: projects.slug,
        status: projects.status,
        developerName: developers.name,
        microMarketName: microMarkets.name,
        reraNumbers: projects.reraNumbers,
        possessionDate: projects.possessionDate,
        priceFromPaise: projects.priceFromPaise,
        priceToPaise: projects.priceToPaise,
        towers: sql<number>`(select count(*)::int from towers t where t.project_id = ${projects.id} and t.deleted_at is null)`,
      })
      .from(projects)
      .innerJoin(microMarkets, eq(microMarkets.id, projects.microMarketId))
      .leftJoin(developers, eq(developers.id, projects.developerId))
      .where(isNull(projects.deletedAt))
      .orderBy(asc(projects.name));
    const counts = await tx
      .select({
        projectId: units.projectId,
        status: sql<UnitStatus>`case when ${units.status} = 'hold' and ${units.holdExpiresAt} <= now() then 'available' else ${units.status}::text end`,
        n: sql<number>`count(*)::int`,
      })
      .from(units)
      .where(isNull(units.deletedAt))
      .groupBy(units.projectId, sql`2`);
    const byProject = new Map<string, Record<UnitStatus, number>>();
    for (const c of counts) {
      const m = byProject.get(c.projectId) ?? emptyCounts();
      m[c.status] += c.n;
      byProject.set(c.projectId, m);
    }
    return rows.map((r) => {
      const c = byProject.get(r.id) ?? emptyCounts();
      return { ...r, counts: c, totalUnits: Object.values(c).reduce((a, b) => a + b, 0) };
    });
  });
}

export async function getInventory(session: Session, projectId: string): Promise<InventoryDTO | null> {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) return null;
  const { dto, released } = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [p] = await tx
      .select({
        id: projects.id,
        name: projects.name,
        slug: projects.slug,
        status: projects.status,
        reraNumbers: projects.reraNumbers,
        possessionDate: projects.possessionDate,
        microMarketName: microMarkets.name,
        developerName: developers.name,
      })
      .from(projects)
      .innerJoin(microMarkets, eq(microMarkets.id, projects.microMarketId))
      .leftJoin(developers, eq(developers.id, projects.developerId))
      .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
      .limit(1);
    if (!p) return { dto: null, released: [] };
    const released = await releaseExpiredHolds(tx, projectId);
    const [towerRows, unitRows, now] = await Promise.all([
      tx
        .select({
          id: towers.id,
          name: towers.name,
          floorsCount: towers.floorsCount,
          unitsPerFloor: towers.unitsPerFloor,
          reraNumber: towers.reraNumber,
          possessionDate: towers.possessionDate,
          constructionStage: towers.constructionStage,
        })
        .from(towers)
        .where(and(eq(towers.projectId, projectId), isNull(towers.deletedAt)))
        .orderBy(asc(towers.position), asc(towers.name)),
      tx
        .select({
          id: units.id,
          towerId: units.towerId,
          floorNumber: floors.number,
          unitNumber: units.unitNumber,
          bhk: units.bhk,
          unitType: units.unitType,
          carpetSqft: units.carpetSqft,
          facing: units.facing,
          status: units.status,
          holdExpiresAt: units.holdExpiresAt,
          holdByUserId: units.holdByUserId,
          holdByName: users.fullName,
          version: units.version,
        })
        .from(units)
        .innerJoin(floors, eq(floors.id, units.floorId))
        .leftJoin(users, eq(users.id, units.holdByUserId))
        .where(and(eq(units.projectId, projectId), isNull(units.deletedAt))),
      tx.execute<{ now: string }>(sql`select now()::text as now`),
    ]);
    return {
      released,
      dto: {
        project: p,
        towers: towerRows,
        units: unitRows.map((u) => ({ ...u, status: u.status as UnitStatus, holdExpiresAt: u.holdExpiresAt ? u.holdExpiresAt.toISOString() : null })),
        at: new Date(now[0]!.now).toISOString(),
      } satisfies InventoryDTO,
    };
  });
  if (released.length) after(() => publishUnitChanges(session.orgId, released.map((r) => r.change)));
  return dto;
}
