import 'server-only';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { branches, microMarkets, roles, teamMembers, teams, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import type { AVAILABILITY } from './users-schema';

export interface UserRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  title: string | null;
  roleId: string;
  roleKey: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
  managerId: string | null;
  managerName: string | null;
  languages: string[];
  territoryIds: string[];
  teamIds: string[];
  availability: (typeof AVAILABILITY)[number];
  isActive: boolean;
  lastSeenAt: string | null;
}

export interface Option {
  id: string;
  name: string;
}

export interface UserFormOptions {
  roles: (Option & { key: string })[];
  branches: Option[];
  teams: Option[];
  managers: Option[];
  territories: Option[];
}

export async function listUsers(session: Session): Promise<UserRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        title: users.title,
        roleId: users.roleId,
        roleKey: roles.key,
        roleName: roles.name,
        branchId: users.branchId,
        branchName: branches.name,
        managerId: users.managerId,
        languages: users.languages,
        territoryIds: users.territoryIds,
        availability: users.availability,
        isActive: users.isActive,
        lastSeenAt: users.lastSeenAt,
      })
      .from(users)
      .innerJoin(roles, eq(roles.id, users.roleId))
      .leftJoin(branches, eq(branches.id, users.branchId))
      .where(isNull(users.deletedAt))
      .orderBy(asc(users.fullName));
    const ids = rows.map((r) => r.id);
    const tm = ids.length
      ? await tx
          .select({ userId: teamMembers.userId, teamId: teamMembers.teamId })
          .from(teamMembers)
          .innerJoin(teams, and(eq(teams.id, teamMembers.teamId), isNull(teams.deletedAt)))
          .where(and(inArray(teamMembers.userId, ids), isNull(teamMembers.deletedAt)))
      : [];
    const names = new Map(rows.map((r) => [r.id, r.fullName]));
    return rows.map((r) => ({
      ...r,
      managerName: r.managerId ? (names.get(r.managerId) ?? null) : null,
      teamIds: tm.filter((t) => t.userId === r.id).map((t) => t.teamId),
      lastSeenAt: r.lastSeenAt ? r.lastSeenAt.toISOString() : null,
    }));
  });
}

export async function userFormOptions(session: Session): Promise<UserFormOptions> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [rs, bs, ts, us, ms] = await Promise.all([
      tx.select({ id: roles.id, name: roles.name, key: roles.key }).from(roles).where(isNull(roles.deletedAt)).orderBy(asc(roles.name)),
      tx.select({ id: branches.id, name: branches.name }).from(branches).where(isNull(branches.deletedAt)).orderBy(asc(branches.name)),
      tx.select({ id: teams.id, name: teams.name }).from(teams).where(isNull(teams.deletedAt)).orderBy(asc(teams.name)),
      tx.select({ id: users.id, name: users.fullName }).from(users).where(and(isNull(users.deletedAt), eq(users.isActive, true))).orderBy(asc(users.fullName)),
      tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.position), asc(microMarkets.name)),
    ]);
    // Super admin role is The Plugin's; only a super admin may hand it out.
    return { roles: session.isSuperAdmin ? rs : rs.filter((r) => r.key !== 'super_admin'), branches: bs, teams: ts, managers: us, territories: ms };
  });
}

export interface MyProfile {
  fullName: string;
  email: string;
  phone: string | null;
  locale: 'en' | 'hi' | 'mr';
  roleName: string;
  availability: (typeof AVAILABILITY)[number];
}

export async function getMyProfile(session: Session): Promise<MyProfile> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [u] = await tx
      .select({ fullName: users.fullName, email: users.email, phone: users.phone, locale: users.locale, availability: users.availability })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);
    if (!u) throw new Error('User not found');
    const locale = u.locale === 'hi' || u.locale === 'mr' ? u.locale : 'en';
    return { ...u, locale, roleName: session.roleName };
  });
}
