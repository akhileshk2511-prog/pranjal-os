// Front desk and settings reads. All run inside withOrg (RLS).
import 'server-only';
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { apiKeys, branches, contacts, leads, microMarkets, roles, users, walkIns } from '@/db/schema';
import { phoneKey } from '@/modules/leads/capture-schema';
import { branchFromScopes, KIOSK_SCOPE } from './kiosk-token';
import { walkInStatus, type WalkInStatus } from './service';

/** Start of today in India, as SQL (no JS clock during render). */
export const IST_TODAY = sql`(date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`;

export interface WalkInRow {
  id: string;
  name: string;
  phone: string;
  mode: 'kiosk' | 'front_desk' | 'qr';
  label: string;
  isRevisit: boolean;
  previousVisits: number;
  checkedInAt: string;
  attendedAt: string | null;
  leftAt: string | null;
  status: WalkInStatus;
  whatsappSent: boolean;
  matchCount: number;
  agentId: string | null;
  agentName: string | null;
  leadId: string | null;
  leadCode: string | null;
  branchName: string | null;
}

export interface LogFilter {
  /** 'all' sees every branch, 'branch' one branch, 'own' only walk-ins assigned to the user. */
  scope: 'all' | 'team' | 'branch' | 'own';
  userId: string;
  branchId: string | null;
}

function scopeWhere(f: LogFilter): SQL | undefined {
  if (f.scope === 'own') return eq(walkIns.assignedUserId, f.userId);
  if (f.scope === 'branch' && f.branchId) return eq(walkIns.branchId, f.branchId);
  return undefined;
}

export async function todayLog(tx: Tx, f: LogFilter): Promise<WalkInRow[]> {
  const rows = await tx
    .select({
      id: walkIns.id, name: walkIns.name, phone: walkIns.phone, mode: walkIns.mode, requirement: walkIns.requirement,
      checkedInAt: walkIns.checkedInAt, attendedAt: walkIns.attendedAt, leftAt: walkIns.leftAt, whatsappSentAt: walkIns.whatsappSentAt,
      matched: walkIns.matchedListingIds, agentId: walkIns.assignedUserId, agentName: users.fullName, leadId: walkIns.leadId, leadCode: leads.code,
      branchName: branches.name,
    })
    .from(walkIns)
    .leftJoin(users, eq(users.id, walkIns.assignedUserId))
    .leftJoin(leads, eq(leads.id, walkIns.leadId))
    .leftJoin(branches, eq(branches.id, walkIns.branchId))
    .where(and(isNull(walkIns.deletedAt), sql`${walkIns.checkedInAt} >= ${IST_TODAY}`, scopeWhere(f)))
    .orderBy(desc(walkIns.checkedInAt))
    .limit(300);
  return rows.map((r) => {
    const req = r.requirement as { label?: string; revisit?: { isRevisit?: boolean; previousVisits?: number } };
    return {
      id: r.id,
      name: r.name,
      phone: r.phone,
      mode: r.mode,
      label: req.label ?? '',
      isRevisit: !!req.revisit?.isRevisit,
      previousVisits: req.revisit?.previousVisits ?? 0,
      checkedInAt: r.checkedInAt.toISOString(),
      attendedAt: r.attendedAt?.toISOString() ?? null,
      leftAt: r.leftAt?.toISOString() ?? null,
      status: walkInStatus(r),
      whatsappSent: !!r.whatsappSentAt,
      matchCount: r.matched.length,
      agentId: r.agentId,
      agentName: r.agentName,
      leadId: r.leadId,
      leadCode: r.leadCode,
      branchName: r.branchName,
    };
  });
}

export interface DeskAgent {
  id: string;
  name: string;
  availability: 'available' | 'away' | 'on_leave' | 'offline';
  /** Walk-ins with this agent right now (attended today, not left). */
  withVisitors: number;
  sameBranch: boolean;
}

/** Agents and sales managers, available first, then by how many visitors they are with. */
export async function deskAgents(tx: Tx, branchId: string | null): Promise<DeskAgent[]> {
  const busy = tx
    .select({ uid: walkIns.assignedUserId, n: sql<number>`count(*)::int`.as('n') })
    .from(walkIns)
    .where(and(isNull(walkIns.deletedAt), sql`${walkIns.checkedInAt} >= ${IST_TODAY}`, isNull(walkIns.leftAt)))
    .groupBy(walkIns.assignedUserId)
    .as('busy');
  const rows = await tx
    .select({ id: users.id, name: users.fullName, availability: users.availability, branchId: users.branchId, n: busy.n })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .leftJoin(busy, eq(busy.uid, users.id))
    .where(and(eq(users.isActive, true), isNull(users.deletedAt), inArray(roles.key, ['agent', 'sales_manager'])))
    .orderBy(asc(users.fullName));
  const rank = { available: 0, away: 1, on_leave: 2, offline: 3 } as const;
  return rows
    .map((r) => ({ id: r.id, name: r.name, availability: r.availability, withVisitors: r.n ?? 0, sameBranch: !branchId || r.branchId === branchId }))
    .sort((a, b) => rank[a.availability] - rank[b.availability] || Number(b.sameBranch) - Number(a.sameBranch) || a.withVisitors - b.withVisitors);
}

export interface AreaChip {
  id: string;
  name: string;
}

/** Areas for the chips: Pranjal's core markets first. */
export async function areaChips(tx: Tx, limit = 12): Promise<AreaChip[]> {
  return tx
    .select({ id: microMarkets.id, name: microMarkets.name })
    .from(microMarkets)
    .where(and(isNull(microMarkets.deletedAt), eq(microMarkets.isPublished, true)))
    .orderBy(desc(microMarkets.isPrimary), asc(microMarkets.position), asc(microMarkets.name))
    .limit(limit);
}

export interface VisitorLookup {
  name: string | null;
  previousVisits: number;
  lastVisitAt: string | null;
  leadCode: string | null;
  ownerName: string | null;
  ownerId: string | null;
}

/** Front desk re-visit check as the phone is typed. */
export async function lookupVisitor(tx: Tx, phone: string): Promise<VisitorLookup | null> {
  const key = phoneKey(phone);
  if (!key) return null;
  const [visits] = await tx
    .select({ n: sql<number>`count(*)::int`, last: sql<Date | null>`max(${walkIns.checkedInAt})`, name: sql<string | null>`(array_agg(${walkIns.name} order by ${walkIns.checkedInAt} desc))[1]` })
    .from(walkIns)
    .where(and(eq(walkIns.phone, `+91${key}`), isNull(walkIns.deletedAt)));
  const [c] = await tx
    .select({ name: contacts.fullName, leadCode: leads.code, ownerName: users.fullName, ownerId: users.id })
    .from(contacts)
    .leftJoin(leads, and(eq(leads.contactId, contacts.id), isNull(leads.deletedAt)))
    .leftJoin(users, eq(users.id, leads.ownerUserId))
    .where(and(eq(contacts.phoneNormalized, key), isNull(contacts.deletedAt)))
    .orderBy(desc(leads.createdAt))
    .limit(1);
  const n = visits?.n ?? 0;
  if (!n && !c) return null;
  const last = visits?.last ? new Date(visits.last) : null;
  return { name: c?.name ?? visits?.name ?? null, previousVisits: n, lastVisitAt: last ? last.toISOString() : null, leadCode: c?.leadCode ?? null, ownerName: c?.ownerName ?? null, ownerId: c?.ownerId ?? null };
}

export interface KioskDeviceRow {
  id: string;
  name: string;
  branchId: string | null;
  branchName: string | null;
  paired: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export async function listKioskDevices(tx: Tx): Promise<KioskDeviceRow[]> {
  const rows = await tx
    .select({ id: apiKeys.id, name: apiKeys.name, scopes: apiKeys.scopes, lastUsedAt: apiKeys.lastUsedAt, createdAt: apiKeys.createdAt, revokedAt: apiKeys.revokedAt })
    .from(apiKeys)
    .where(and(isNull(apiKeys.deletedAt), sql`${KIOSK_SCOPE} = any(${apiKeys.scopes})`))
    .orderBy(desc(apiKeys.createdAt));
  const bs = await tx.select({ id: branches.id, name: branches.name }).from(branches).where(isNull(branches.deletedAt));
  const bName = new Map(bs.map((b) => [b.id, b.name]));
  return rows.map((r) => {
    const branchId = branchFromScopes(r.scopes);
    return {
      id: r.id,
      name: r.name,
      branchId,
      branchName: branchId ? (bName.get(branchId) ?? null) : null,
      paired: !!r.lastUsedAt,
      lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      revokedAt: r.revokedAt?.toISOString() ?? null,
    };
  });
}

export async function listBranches(tx: Tx): Promise<{ id: string; name: string; code: string }[]> {
  return tx.select({ id: branches.id, name: branches.name, code: branches.code }).from(branches).where(isNull(branches.deletedAt)).orderBy(asc(branches.name));
}
