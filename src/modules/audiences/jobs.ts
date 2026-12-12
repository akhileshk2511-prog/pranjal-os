import 'server-only';
import { withOrg } from '@/db/client';
import { runAudienceSync } from './service';

export async function runAudienceJob(orgId: string, syncId: string): Promise<void> {
  await withOrg({ orgId }, (tx) => runAudienceSync(tx, syncId));
}
