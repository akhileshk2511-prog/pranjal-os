import 'server-only';
import { requireSession } from '@/lib/auth';
import type { AppModule, PermAction, Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';

export type Access = { session: Session; allowed: true; canEdit: boolean } | { session: Session; allowed: false; canEdit: false };

/**
 * Settings screens need `settings.view` to open at all (so callers, agents and front desk see a no-access state),
 * plus the module's own view permission. canEdit reflects the edit permission for that module.
 */
export async function settingsAccess(module: AppModule, edit: PermAction = 'edit'): Promise<Access> {
  const session = await requireSession();
  const allowed = can(session, 'settings', 'view') && can(session, module, 'view');
  if (!allowed) return { session, allowed: false, canEdit: false };
  return { session, allowed: true, canEdit: can(session, module, edit) };
}
