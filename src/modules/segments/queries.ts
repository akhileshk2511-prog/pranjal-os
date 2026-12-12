// Segment reads for the list, the builder and the pickers used by workflows and broadcasts.
import 'server-only';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { leadSources, microMarkets, pipelines, segments, stages, tags, users } from '@/db/schema';
import { parseDefinition, parseDefinitionStrict } from './service';
import type { SegmentDefinition } from './definition';

export interface SegmentRow {
  id: string;
  name: string;
  definition: SegmentDefinition;
  isDynamic: boolean;
  memberCount: number;
  lastComputedAt: string | null;
  updatedAt: string;
  usedBy: number;
  /** Written by another module (for example an ads audience): shown, never edited here. */
  managed: boolean;
}

/** Saved segments; the frozen audiences broadcasts create for themselves are left out. */
const notFrozen = sql`coalesce(${segments.definition}->>'source', '') <> 'broadcast'`;

export async function listSegments(tx: Tx): Promise<SegmentRow[]> {
  const rows = await tx
    .select({
      id: segments.id, name: segments.name, definition: segments.definition, isDynamic: segments.isDynamic, memberCount: segments.memberCount,
      lastComputedAt: segments.lastComputedAt, updatedAt: segments.updatedAt,
      usedBy: sql<number>`(select count(*)::int from workflows w where w.deleted_at is null and w.trigger_config->>'segmentId' = ${segments.id}::text)`,
    })
    .from(segments)
    .where(and(isNull(segments.deletedAt), notFrozen))
    .orderBy(desc(segments.updatedAt))
    .limit(300);
  return rows.map((r) => ({ ...r, managed: !parseDefinitionStrict(r.definition), definition: parseDefinition(r.definition), lastComputedAt: r.lastComputedAt?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString() }));
}

export async function getSegment(tx: Tx, id: string): Promise<SegmentRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const all = await tx
    .select({ id: segments.id, name: segments.name, definition: segments.definition, isDynamic: segments.isDynamic, memberCount: segments.memberCount, lastComputedAt: segments.lastComputedAt, updatedAt: segments.updatedAt })
    .from(segments)
    .where(and(eq(segments.id, id), isNull(segments.deletedAt), notFrozen))
    .limit(1);
  const r = all[0];
  return r ? { ...r, usedBy: 0, managed: !parseDefinitionStrict(r.definition), definition: parseDefinition(r.definition), lastComputedAt: r.lastComputedAt?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString() } : null;
}

export async function segmentPicker(tx: Tx): Promise<{ id: string; name: string; count: number }[]> {
  return tx
    .select({ id: segments.id, name: segments.name, count: segments.memberCount })
    .from(segments)
    .where(and(isNull(segments.deletedAt), notFrozen))
    .orderBy(asc(segments.name));
}

export interface Option { id: string; name: string }
export interface SegmentOptions { stages: Option[]; sources: Option[]; areas: Option[]; owners: Option[]; tags: Option[] }

export async function segmentOptions(tx: Tx): Promise<SegmentOptions> {
  const [st, so, ar, ow, tg] = await Promise.all([
    tx
      .select({ id: stages.id, name: sql<string>`${pipelines.name} || ': ' || ${stages.name}` })
      .from(stages)
      .innerJoin(pipelines, eq(pipelines.id, stages.pipelineId))
      .where(and(isNull(stages.deletedAt), isNull(pipelines.deletedAt)))
      .orderBy(asc(pipelines.name), asc(stages.position)),
    tx.select({ id: leadSources.id, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)).orderBy(asc(leadSources.name)),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
    tx.select({ id: users.id, name: users.fullName }).from(users).where(and(isNull(users.deletedAt), eq(users.isActive, true))).orderBy(asc(users.fullName)),
    tx.select({ id: tags.id, name: tags.name }).from(tags).where(isNull(tags.deletedAt)).orderBy(asc(tags.name)),
  ]);
  return { stages: st, sources: so, areas: ar, owners: ow, tags: tg };
}
