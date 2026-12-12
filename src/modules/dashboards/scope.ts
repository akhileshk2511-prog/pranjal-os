// Data scope for dashboard queries: the same rules as rbac.scopeWhere, on a raw column expression.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { AppModule, Session } from '@/lib/auth/types';
import { scopeFor } from '@/lib/rbac';

type ScopeSession = Pick<Session, 'permissions' | 'isSuperAdmin' | 'userId' | 'teamIds' | 'branchId'>;

/** SQL condition on a user id column (pass a trusted constant, e.g. 'l.owner_user_id'). Always returns a condition. */
export function scopeOn(session: ScopeSession, module: AppModule, column: string): SQL {
  if (!/^[a-z_][a-z0-9_.]*$/i.test(column)) throw new Error('Bad column');
  const col = sql.raw(column);
  switch (scopeFor(session, module, 'view')) {
    case 'all':
      return sql`true`;
    case 'branch':
      if (!session.branchId) return sql`${col} = ${session.userId}`;
      return sql`${col} in (select u.id from users u where u.branch_id = ${session.branchId} and u.deleted_at is null)`;
    case 'team': {
      if (!session.teamIds.length) return sql`${col} = ${session.userId}`;
      const ids = sql.join(session.teamIds.map((id) => sql`${id}::uuid`), sql`, `);
      return sql`(${col} = ${session.userId} or ${col} in (select tm.user_id from team_members tm where tm.team_id in (${ids}) and tm.deleted_at is null))`;
    }
    case 'own':
      return sql`${col} = ${session.userId}`;
    default:
      return sql`false`;
  }
}
