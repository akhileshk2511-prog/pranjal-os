import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { isLiveMode, waConnection } from '@/modules/whatsapp/connection';
import { listTemplates } from '../queries';
import { TemplatesView } from './templates-view';

export async function TemplatesBody() {
  const session = await requireSession();
  if (!can(session, 'templates', 'view')) return <NoAccess what="Message templates" />;
  const [templates, connected] = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => Promise.all([listTemplates(tx), waConnection(tx).then((c) => !!c && isLiveMode())]));
  return <TemplatesView templates={templates} whatsappLive={connected} canEdit={can(session, 'templates', 'edit')} />;
}
