// The slice of the portal session that tenant, buyer and partner queries need. Tests build it by hand.
import type { PortalSession } from '@/modules/portal/auth';

export type PortalViewer = Pick<PortalSession, 'orgId' | 'portalUserId' | 'contactId' | 'partnerId' | 'kind' | 'name'>;
