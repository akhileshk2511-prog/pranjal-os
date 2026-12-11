import 'server-only';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { branches, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';

export interface BranchRow {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  isHeadOffice: boolean;
  userCount: number;
}

export async function listBranches(session: Session): Promise<BranchRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: branches.id,
        name: branches.name,
        code: branches.code,
        address: branches.address,
        phone: branches.phone,
        isHeadOffice: branches.isHeadOffice,
        userCount: count(users.id),
      })
      .from(branches)
      .leftJoin(users, and(eq(users.branchId, branches.id), isNull(users.deletedAt)))
      .where(isNull(branches.deletedAt))
      .groupBy(branches.id)
      .orderBy(asc(branches.name));
    return rows.map((r) => ({ ...r, userCount: Number(r.userCount) }));
  });
}
