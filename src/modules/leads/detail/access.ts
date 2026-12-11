// Record-level visibility for a single lead: data scope on the owner, or presales user, or collaborator.
import 'server-only';
import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { leads } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import type { PermAction } from '@/lib/auth/types';

export function leadVisibleWhere(session: Session, perm: PermAction = 'view'): SQL {
  const scoped = scopeWhere(session, 'leads', perm, leads.ownerUserId);
  const parts: (SQL | undefined)[] = [
    scoped ?? sql`true`,
    eq(leads.presalesUserId, session.userId),
    sql`exists (select 1 from lead_collaborators lc where lc.lead_id = ${leads.id} and lc.user_id = ${session.userId} and lc.deleted_at is null)`,
  ];
  return and(isNull(leads.deletedAt), or(...parts))!;
}

/** Returns the lead id when the session may act on it with this permission, else null. Accepts id or code. */
export async function resolveLead(tx: Tx, session: Session, idOrCode: string, perm: PermAction = 'view'): Promise<{ id: string; contactId: string } | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrCode);
  const [row] = await tx
    .select({ id: leads.id, contactId: leads.contactId })
    .from(leads)
    .where(and(isUuid ? eq(leads.id, idOrCode) : eq(leads.code, idOrCode.toUpperCase()), leadVisibleWhere(session, perm)))
    .limit(1);
  return row ?? null;
}
