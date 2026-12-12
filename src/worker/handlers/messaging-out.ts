// Outbound bulk messaging: broadcasts (WhatsApp/SMS) and email campaigns.
import type { Job } from 'pg-boss';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { runBroadcast } from '@/modules/broadcasts/jobs';
import { runEmailCampaign } from '@/modules/email-campaigns/jobs';

export async function msgBroadcast(jobs: Job<QueuePayloads['msg.broadcast']>[]): Promise<void> {
  for (const job of jobs) await runBroadcast(job.data.orgId, job.data.broadcastId);
}

export async function emailCampaign(jobs: Job<QueuePayloads['email.campaign']>[]): Promise<void> {
  for (const job of jobs) await runEmailCampaign(job.data.orgId, job.data.campaignId);
}
