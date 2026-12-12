import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { listTemplates } from '../queries';
import { TemplatesView } from './templates-view';

export async function TemplatesBody() {
  const session = await requireSession();
  if (!can(session, 'templates', 'view')) return <NoAccess what="Message templates" />;
  const templates = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listTemplates(tx));
  return <TemplatesView templates={templates} canEdit={can(session, 'templates', 'edit')} />;
}
