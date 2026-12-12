// My day tiles: new leads, outbound calls and site visits for today (IST), each in the viewer's own data scope
// (an agent sees their own, a manager their team, a director everyone). Three small indexed counts in one
// transaction; the hint carries yesterday's figure so the number has context.
import 'server-only';
import { and, count, eq, gte, inArray, isNull, lt, not } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { calls, leads, listings, visits } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { can, scopeWhere } from '@/lib/rbac';

export interface DayStat {
  value: number | null; // null: the viewer may not see this module
  yesterday: number;
}
export interface MyDayStats {
  newLeads: DayStat;
  calls: DayStat;
  visits: DayStat;
}

const IST_OFFSET_MS = 330 * 60_000;

/** Start of today in India (00:00 IST) as a UTC instant, plus the starts of yesterday and tomorrow. */
export function istDayBounds(now: Date = new Date()): { yesterday: Date; today: Date; tomorrow: Date } {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const midnightIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET_MS;
  const day = 24 * 60 * 60_000;
  return { yesterday: new Date(midnightIst - day), today: new Date(midnightIst), tomorrow: new Date(midnightIst + day) };
}

const COUNTED_VISITS = ['requested', 'scheduled', 'confirmed', 'checked_in', 'completed'] as const;

export async function myDayStats(session: Session, now: Date = new Date()): Promise<MyDayStats> {
  const { yesterday, today, tomorrow } = istDayBounds(now);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const leadStat = async (from: Date, to: Date) => {
      const [r] = await tx
        .select({ n: count() })
        .from(leads)
        .where(and(isNull(leads.deletedAt), gte(leads.createdAt, from), lt(leads.createdAt, to), scopeWhere(session, 'leads', 'view', leads.ownerUserId)));
      return r?.n ?? 0;
    };
    const callStat = async (from: Date, to: Date) => {
      const [r] = await tx
        .select({ n: count() })
        .from(calls)
        .where(and(eq(calls.direction, 'outbound'), not(eq(calls.status, 'cancelled')), gte(calls.createdAt, from), lt(calls.createdAt, to), scopeWhere(session, 'calls', 'view', calls.userId)));
      return r?.n ?? 0;
    };
    const visitStat = async (from: Date, to: Date) => {
      const [r] = await tx
        .select({ n: count() })
        .from(visits)
        .where(and(isNull(visits.deletedAt), inArray(visits.status, [...COUNTED_VISITS]), gte(visits.scheduledStart, from), lt(visits.scheduledStart, to), scopeWhere(session, 'visits', 'view', visits.agentUserId)));
      return r?.n ?? 0;
    };
    const showLeads = can(session, 'leads', 'view');
    const showCalls = can(session, 'calls', 'view');
    const showVisits = can(session, 'visits', 'view');
    const [l0, l1, c0, c1, v0, v1] = await Promise.all([
      showLeads ? leadStat(today, tomorrow) : 0,
      showLeads ? leadStat(yesterday, today) : 0,
      showCalls ? callStat(today, tomorrow) : 0,
      showCalls ? callStat(yesterday, today) : 0,
      showVisits ? visitStat(today, tomorrow) : 0,
      showVisits ? visitStat(yesterday, today) : 0,
    ]);
    return {
      newLeads: { value: showLeads ? l0 : null, yesterday: l1 },
      calls: { value: showCalls ? c0 : null, yesterday: c1 },
      visits: { value: showVisits ? v0 : null, yesterday: v1 },
    };
  });
}

export interface SetupProgress {
  hasListing: boolean;
  hasPublishedListing: boolean;
  hasLead: boolean;
  hasVisit: boolean;
}

/** Getting started checklist: whether the organisation has done each first step. Four cheap existence checks. */
export async function setupProgress(session: Session): Promise<SetupProgress> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const one = async (q: Promise<unknown[]>) => (await q).length > 0;
    const [hasListing, hasPublishedListing, hasLead, hasVisit] = await Promise.all([
      one(tx.select({ id: listings.id }).from(listings).where(isNull(listings.deletedAt)).limit(1)),
      one(tx.select({ id: listings.id }).from(listings).where(and(isNull(listings.deletedAt), eq(listings.isPublished, true))).limit(1)),
      one(tx.select({ id: leads.id }).from(leads).where(isNull(leads.deletedAt)).limit(1)),
      one(tx.select({ id: visits.id }).from(visits).where(isNull(visits.deletedAt)).limit(1)),
    ]);
    return { hasListing, hasPublishedListing, hasLead, hasVisit };
  });
}
