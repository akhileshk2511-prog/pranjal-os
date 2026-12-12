import 'server-only';
import { withOrg } from '@/db/client';
import { enqueue } from '@/lib/jobs';
import { toastUser } from '@/lib/realtime/server';
import { processEmailBatch } from './service';

export async function enqueueEmailCampaign(orgId: string, campaignId: string, startAfter?: Date): Promise<void> {
  await enqueue('email.campaign', { orgId, campaignId }, { ...(startAfter ? { startAfter } : {}), retryLimit: 2 });
}

export async function runEmailCampaign(orgId: string, campaignId: string): Promise<void> {
  const r = await withOrg({ orgId }, (tx) => processEmailBatch(tx, campaignId));
  if (!r.done) {
    await enqueueEmailCampaign(orgId, campaignId, r.resumeAt);
    return;
  }
  if (r.userId && r.sent) await toastUser(r.userId, { title: `Email "${r.name}" sent`, description: `${r.sent.toLocaleString('en-IN')} emails in the last batch`, tone: 'success' });
}
