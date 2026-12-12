// Segment SQL: compile a definition to a lead filter, count it, list a sample, materialise members, test one lead.
// Members are one row per contact (the newest open lead wins), the same shape broadcasts read.
import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { segmentMembers, segments } from '@/db/schema';
import { definitionSchema, type SegmentDefinition } from './definition';
import { whereFor } from './sql';

export { whereFor };

const MEMBER_CAP = 20_000;

/** Null for definitions this builder does not own (for example an ads audience written by another module). */
export function parseDefinitionStrict(raw: unknown): SegmentDefinition | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { rules?: unknown }).rules)) return null;
  const r = definitionSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export function parseDefinition(raw: unknown): SegmentDefinition {
  return parseDefinitionStrict(raw) ?? { match: 'all', rules: [] };
}

export async function countSegment(tx: Tx, d: SegmentDefinition): Promise<{ contacts: number; leads: number }> {
  const [r] = await tx.execute<{ contacts: number; leads: number }>(sql`
    select count(distinct l.contact_id)::int as contacts, count(*)::int as leads
    from leads l join contacts c on c.id = l.contact_id where ${whereFor(d)}`);
  return { contacts: r?.contacts ?? 0, leads: r?.leads ?? 0 };
}

export interface SampleMember { leadId: string; code: string; name: string; intent: string; status: string; temperature: string; score: number }

export async function sampleSegment(tx: Tx, d: SegmentDefinition, limit = 8): Promise<SampleMember[]> {
  const rows = await tx.execute<{ id: string; code: string; full_name: string; intent: string; status: string; temperature: string; score: number }>(sql`
    select l.id, l.code, c.full_name, l.intent::text as intent, l.status::text as status, l.temperature::text as temperature, l.score
    from leads l join contacts c on c.id = l.contact_id where ${whereFor(d)}
    order by l.score desc, l.created_at desc limit ${limit}`);
  return rows.map((r) => ({ leadId: r.id, code: r.code, name: r.full_name, intent: r.intent, status: r.status, temperature: r.temperature, score: r.score }));
}

/** Rebuilds segment_members from the definition. Returns the new member count. */
export async function recomputeSegment(tx: Tx, segmentId: string): Promise<number> {
  const [s] = await tx.select().from(segments).where(eq(segments.id, segmentId)).limit(1);
  if (!s || s.deletedAt) return 0;
  const def = parseDefinitionStrict(s.definition);
  if (!def) return s.memberCount; // members are managed by whoever wrote this definition
  await tx.delete(segmentMembers).where(eq(segmentMembers.segmentId, segmentId));
  const res = await tx.execute<{ n: number }>(sql`
    with picked as (
      select distinct on (l.contact_id) l.contact_id, l.id as lead_id
      from leads l join contacts c on c.id = l.contact_id where ${whereFor(def)}
      order by l.contact_id, (l.status in ('new', 'open')) desc, l.created_at desc
      limit ${MEMBER_CAP}
    ), ins as (
      insert into segment_members (organisation_id, segment_id, contact_id, lead_id)
      select ${s.organisationId}, ${segmentId}, contact_id, lead_id from picked
      returning 1
    ) select count(*)::int as n from ins`);
  const n = res[0]?.n ?? 0;
  await tx.update(segments).set({ memberCount: n, lastComputedAt: new Date() }).where(eq(segments.id, segmentId));
  return n;
}

/** True when this lead matches the segment right now (used by workflow triggers). */
export async function leadInSegment(tx: Tx, segmentId: string, leadId: string): Promise<boolean> {
  const [s] = await tx.select({ definition: segments.definition }).from(segments).where(and(eq(segments.id, segmentId))).limit(1);
  if (!s) return false;
  const def = parseDefinitionStrict(s.definition);
  if (!def) {
    const [m] = await tx.select({ id: segmentMembers.id }).from(segmentMembers).where(and(eq(segmentMembers.segmentId, segmentId), sql`${segmentMembers.leadId} = ${leadId}`)).limit(1);
    return !!m;
  }
  const [r] = await tx.execute<{ ok: boolean }>(sql`
    select exists (select 1 from leads l join contacts c on c.id = l.contact_id where l.id = ${leadId} and ${whereFor(def)}) as ok`);
  return !!r?.ok;
}

/** Members (contact, lead) for enrolling a segment in a workflow. Recomputes dynamic segments first. */
export async function segmentMemberLeads(tx: Tx, segmentId: string): Promise<{ contactId: string; leadId: string | null }[]> {
  const [s] = await tx.select({ isDynamic: segments.isDynamic }).from(segments).where(eq(segments.id, segmentId)).limit(1);
  if (!s) return [];
  if (s.isDynamic) await recomputeSegment(tx, segmentId);
  const rows = await tx.select({ contactId: segmentMembers.contactId, leadId: segmentMembers.leadId }).from(segmentMembers).where(eq(segmentMembers.segmentId, segmentId)).limit(MEMBER_CAP);
  return rows;
}

/** Broadcasts call this before reading members, so a saved dynamic segment is never stale. */
export async function refreshIfDynamic(tx: Tx, segmentId: string): Promise<void> {
  const [s] = await tx.select({ isDynamic: segments.isDynamic }).from(segments).where(eq(segments.id, segmentId)).limit(1);
  if (s?.isDynamic) await recomputeSegment(tx, segmentId);
}
