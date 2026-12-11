import 'server-only';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { branches, teamMembers, teams, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import type { TEAM_KINDS } from './teams-schema';

export interface TeamRow {
  id: string;
  name: string;
  kind: (typeof TEAM_KINDS)[number];
  branchId: string | null;
  branchName: string | null;
  leadUserId: string | null;
  members: { userId: string; fullName: string; isLead: boolean }[];
}

export async function listTeams(session: Session): Promise<TeamRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const ts = await tx
      .select({ id: teams.id, name: teams.name, kind: teams.kind, branchId: teams.branchId, branchName: branches.name, leadUserId: teams.managerUserId })
      .from(teams)
      .leftJoin(branches, eq(branches.id, teams.branchId))
      .where(isNull(teams.deletedAt))
      .orderBy(asc(teams.name));
    if (ts.length === 0) return [];
    const ms = await tx
      .select({ teamId: teamMembers.teamId, userId: teamMembers.userId, isLead: teamMembers.isLead, fullName: users.fullName })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .where(and(inArray(teamMembers.teamId, ts.map((t) => t.id)), isNull(teamMembers.deletedAt), isNull(users.deletedAt)))
      .orderBy(asc(users.fullName));
    return ts.map((t) => ({ ...t, members: ms.filter((m) => m.teamId === t.id).map(({ userId, fullName, isLead }) => ({ userId, fullName, isLead })) }));
  });
}
