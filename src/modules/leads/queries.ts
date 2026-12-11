// Leads list reads: keyset pages of slim rows, filter options and the orphan count.
// Every read runs inside withOrg (RLS) and is scoped with C2's leadVisibleWhere (owner scope, presales, collaborators).
import 'server-only';
import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { campaigns, contacts, leadSources, leads, microMarkets, pipelines, stages, teamMembers, teams, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { fieldAccess, maskPhone } from '@/lib/rbac';
import { leadVisibleWhere } from './detail/access';

export { isOrphan } from './list-types';
export type { LeadListOptions, LeadRow, LeadsPage } from './list-types';
import type { LeadListOptions, LeadRow, LeadsPage } from './list-types';

const iso = (d: Date | string | null | undefined): string | null => (d == null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString());

function phoneFor(session: Session, phone: string | null): { phone: string | null; masked: boolean } {
  const access = fieldAccess(session, 'contacts', 'primaryPhone');
  if (access === 'hidden') return { phone: null, masked: true };
  if (access === 'masked') return { phone: maskPhone(phone), masked: true };
  return { phone, masked: false };
}

/** Rows not deleted and visible to this session. */
export function leadListWhere(session: Session): SQL {
  return leadVisibleWhere(session, 'view');
}

/**
 * One keyset page ordered by created_at desc, id desc. Measured 14.5 ms for 1,000 of 10,240 rows (top-N heapsort).
 * Owner, source and stage come from small joined tables; next task is an indexed scalar subquery.
 */
export async function listLeadsPageTx(
  tx: Tx,
  session: Session,
  opts: { cursor?: { createdAt: string; id: string } | null; limit?: number },
): Promise<LeadsPage> {
  const t0 = performance.now();
  const limit = Math.min(Math.max(opts.limit ?? 1000, 1), 5000);
  const cur = opts.cursor;
  const keyset = cur
    ? sql`(${leads.createdAt}, ${leads.id}) < (${cur.createdAt}::timestamptz, ${cur.id}::uuid)`
    : undefined;
  const owner = users;
  const rows = await tx
    .select({
      id: leads.id,
      code: leads.code,
      contactId: leads.contactId,
      name: contacts.fullName,
      phone: contacts.primaryPhone,
      email: contacts.primaryEmail,
      sourceId: leads.sourceId,
      sourceKey: leadSources.key,
      sourceName: leadSources.name,
      subSource: leads.subSource,
      pipelineId: leads.pipelineId,
      stageId: leads.stageId,
      stageName: stages.name,
      stageCategory: stages.category,
      status: leads.status,
      temperature: leads.temperature,
      score: leads.score,
      ownerUserId: leads.ownerUserId,
      ownerName: owner.fullName,
      ownerActive: sql<boolean>`coalesce(${owner.isActive} and ${owner.deletedAt} is null, false)`,
      teamId: leads.teamId,
      intent: leads.intent,
      segment: leads.segment,
      purpose: leads.purpose,
      microMarketIds: leads.microMarketIds,
      budgetMaxPaise: leads.budgetMaxPaise,
      rentMaxPaise: leads.rentMaxPaise,
      createdAt: leads.createdAt,
      lastActivityAt: leads.lastActivityAt,
      nextTask: sql<string | null>`(select t.due_at::text || '|' || t.title from tasks t where t.lead_id = ${leads.id} and t.status = 'open' and t.deleted_at is null order by t.due_at asc nulls last limit 1)`,
      reEngagedCount: leads.reEngagedCount,
      timeToFirstContactSeconds: leads.timeToFirstContactSeconds,
    })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .leftJoin(leadSources, eq(leadSources.id, leads.sourceId))
    .leftJoin(owner, eq(owner.id, leads.ownerUserId))
    .where(and(leadListWhere(session), keyset))
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(limit + 1);

  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  const out: LeadRow[] = page.map((r) => {
    const p = phoneFor(session, r.phone);
    const [due, ...title] = r.nextTask ? r.nextTask.split('|') : [];
    return {
      ...r,
      phone: p.phone,
      phoneMasked: p.masked,
      ownerActive: !!r.ownerActive,
      createdAt: iso(r.createdAt)!,
      lastActivityAt: iso(r.lastActivityAt),
      nextTaskAt: due ? iso(due) : null,
      nextTaskTitle: title.length ? title.join('|') : null,
      microMarketIds: r.microMarketIds ?? [],
      score: r.score ?? 0,
    };
  });
  const last = page[page.length - 1];
  return {
    rows: out,
    next: more && last ? { createdAt: iso(last.createdAt)!, id: last.id } : null,
    ms: Math.round((performance.now() - t0) * 10) / 10,
  };
}

export function listLeadsPage(session: Session, opts: { cursor?: { createdAt: string; id: string } | null; limit?: number }): Promise<LeadsPage> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listLeadsPageTx(tx, session, opts));
}

/** Leads with no owner, or whose owner is inactive or removed (within the session's scope). */
export async function orphanCountTx(tx: Tx, session: Session): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerUserId))
    .where(
      and(
        leadListWhere(session),
        sql`${leads.status} in ('new','open')`,
        or(isNull(leads.ownerUserId), eq(users.isActive, false), sql`${users.deletedAt} is not null`),
      ),
    );
  return r?.n ?? 0;
}

export async function leadListOptionsTx(tx: Tx): Promise<LeadListOptions> {
  const [src, stg, own, tms, mms, cmp] = await Promise.all([
    tx.select({ id: leadSources.id, key: leadSources.key, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)).orderBy(asc(leadSources.name)),
    tx
      .select({ id: stages.id, name: stages.name, pipelineId: stages.pipelineId, pipelineName: pipelines.name, category: stages.category, position: stages.position })
      .from(stages)
      .innerJoin(pipelines, eq(pipelines.id, stages.pipelineId))
      .where(and(isNull(stages.deletedAt), isNull(pipelines.deletedAt)))
      .orderBy(asc(pipelines.position), asc(stages.position)),
    tx.select({ id: users.id, name: users.fullName, isActive: users.isActive }).from(users).where(isNull(users.deletedAt)).orderBy(asc(users.fullName)),
    tx
      .select({ id: teams.id, name: teams.name, memberIds: sql<string[]>`coalesce(array_agg(${teamMembers.userId}) filter (where ${teamMembers.userId} is not null), '{}')` })
      .from(teams)
      .leftJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), isNull(teamMembers.deletedAt)))
      .where(isNull(teams.deletedAt))
      .groupBy(teams.id, teams.name)
      .orderBy(asc(teams.name)),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
    tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(and(isNull(campaigns.deletedAt), sql`${campaigns.status} in ('active','paused','draft')`)).orderBy(asc(campaigns.name)),
  ]);
  return { sources: src, stages: stg, owners: own, teams: tms, microMarkets: mms, campaigns: cmp };
}

/** Everything the leads page needs for first paint, in one transaction. */
export async function leadsPageData(session: Session, limit = 1000) {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const page = await listLeadsPageTx(tx, session, { limit });
    const [options, orphans] = await Promise.all([leadListOptionsTx(tx), orphanCountTx(tx, session)]);
    return { page, options, orphans };
  });
}
