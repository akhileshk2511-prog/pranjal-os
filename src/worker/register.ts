// Registers every implemented queue handler and cron schedule on a pg-boss instance.
import type { PgBoss } from 'pg-boss';
import { SCHEDULES, type QueueName } from '@/lib/jobs/queues';
import { notificationsDeliver, systemPing } from './handlers/system';
import { mediaProcess } from './handlers/media';
import { matchListing, matchRequirement } from './handlers/matching';
import { importRun } from './handlers/imports';
import { leadScore, leadScoreNightly } from './handlers/scoring';
import { leadSla } from './handlers/sla';
import { leadRoute } from './handlers/routing';
import { digestDaily, reminderTick } from './handlers/tasks';
import { callInsta, queueScrub, telephonyEvent } from './handlers/telephony';
import { leadIngest } from './handlers/ingest';
import { emailCampaign, msgBroadcast } from './handlers/messaging-out';
import { visitReminderTick } from '@/modules/visits/jobs';
import { keysOverdueTick } from '@/modules/keys/jobs';
import { workflowRunJob, workflowTick } from '@/modules/workflows/jobs';
import { leaseRenewalTick } from '@/modules/leases/jobs';
import { whatsappBot, whatsappEvent, whatsappMedia } from './handlers/whatsapp';
import { unitHoldExpire } from '@/modules/inventory/jobs';

export async function registerHandlers(boss: PgBoss): Promise<QueueName[]> {
  const fast = { pollingIntervalSeconds: 2, notifyPollingIntervalSeconds: 30 } as const;
  await boss.work('system.ping', fast, systemPing);
  await boss.work('notifications.deliver', fast, notificationsDeliver);
  await boss.work('media.process', { pollingIntervalSeconds: 2, batchSize: 2 }, mediaProcess);
  await boss.work('match.listing', { pollingIntervalSeconds: 2, batchSize: 5 }, matchListing);
  await boss.work('match.requirement', { pollingIntervalSeconds: 2, batchSize: 5 }, matchRequirement);
  await boss.work('import.run', fast, importRun);
  await boss.work('lead.score', { pollingIntervalSeconds: 2, batchSize: 10 }, leadScore);
  await boss.work('lead.score.nightly', fast, leadScoreNightly);
  await boss.work('lead.sla', { pollingIntervalSeconds: 2, batchSize: 5 }, leadSla);
  await boss.work('lead.route', fast, leadRoute);
  await boss.work('lead.ingest', { pollingIntervalSeconds: 2, batchSize: 5 }, leadIngest);
  await boss.work<import('@/lib/jobs/queues').QueuePayloads['call.post']>('call.post', { pollingIntervalSeconds: 2, batchSize: 5 }, async (jobs) => (await import('@/modules/ai/transcripts/jobs')).callPost(jobs)); // M15 lane A: transcript, summary, QA
  await boss.work('reminder.tick', fast, async () => {
    await reminderTick();
    await visitReminderTick(); // M8: visit reminders and missed-visit alerts
    await keysOverdueTick(); // M9: one alert per overdue key checkout
    await workflowTick(); // M11: wake runs whose job was lost, refresh saved segments
    await (await import('@/modules/cms/pages/jobs')).cmsPublishTick(); // M12: scheduled page publishing
    await (await import('@/modules/cms/blog/jobs')).publishDuePosts(); // M12 lane D: scheduled blog posts and guides
    await (await import('@/modules/rollups')).rollupsTick(); // M14 lane C: dashboard rollups, refreshed when over a minute old
    await (await import('@/modules/reports/jobs')).reportScheduleTick(); // M14 lane D: queue due scheduled reports
    await (await import('@/modules/privacy/jobs')).securityTick(); // M16-D: drop expired rate limit windows
  });
  await boss.work<import('@/lib/jobs/queues').QueuePayloads['report.scheduled']>('report.scheduled', fast, async (jobs) => {
    const { runSchedule } = await import('@/modules/reports/jobs'); // M14 lane D: run as each recipient, send by email and WhatsApp
    for (const j of jobs) await runSchedule(j.data.orgId, j.data.scheduleId);
  });
  await boss.work('lease.renewal', fast, async () => {
    await leaseRenewalTick(); // M9: 90/60/30 day renewal reminders, expiry
  });
  await boss.work('digest.daily', fast, async () => {
    await digestDaily();
    await (await import('@/modules/bookings/jobs')).financeDaily(); // M10 lane D: raise due demands, overdue interest
    await (await import('@/modules/portal/owner/weekly')).ownerWeeklyTick(); // M13 lane A: Monday owner listing report on WhatsApp
    await (await import('@/modules/ai/briefing/service')).briefingDaily(); // M15 lane B: morning briefing per person, in-app and WhatsApp (mock)
    await (await import('@/modules/privacy/jobs')).retentionDaily(); // M16-D: DPDP retention, old sessions and codes
  });
  await boss.work('telephony.event', { pollingIntervalSeconds: 1, batchSize: 20, localConcurrency: 2, burstWhenBatchFull: true }, telephonyEvent);
  await boss.work('call.insta', fast, callInsta);
  await boss.work('queue.scrub', fast, queueScrub);
  await boss.work('msg.broadcast', fast, msgBroadcast);
  await boss.work('email.campaign', fast, emailCampaign);
  // Delayed jobs (mock receipts) never NOTIFY when they come due, so poll often instead of relying on the 30 s backstop.
  await boss.work('whatsapp.event', { pollingIntervalSeconds: 0.5, notifyPollingIntervalSeconds: 0.5, batchSize: 20, localConcurrency: 2, burstWhenBatchFull: true }, whatsappEvent);
  await boss.work('whatsapp.media', { pollingIntervalSeconds: 1, batchSize: 5, localConcurrency: 2 }, whatsappMedia);
  await boss.work('whatsapp.bot', { pollingIntervalSeconds: 1, batchSize: 1, localConcurrency: 3 }, whatsappBot);
  // M10: unit holds end on time (delayed jobs, so poll every second).
  await boss.work('unit.hold.expire', { pollingIntervalSeconds: 1, batchSize: 20 }, unitHoldExpire);
  // M11 lane B: offline conversions (Meta CAPI, Google) and audience uploads.
  await boss.work<import('@/lib/jobs/queues').QueuePayloads['ads.conversion']>('ads.conversion', { pollingIntervalSeconds: 1, batchSize: 10 }, async (jobs) => {
    const { runConversionDelivery } = await import('@/modules/conversions/jobs');
    for (const j of jobs) await runConversionDelivery(j.data.orgId, j.data.conversionEventId);
  });
  await boss.work<import('@/lib/jobs/queues').QueuePayloads['ads.audience']>('ads.audience', fast, async (jobs) => {
    const { runAudienceJob } = await import('@/modules/audiences/jobs');
    for (const j of jobs) await runAudienceJob(j.data.orgId, j.data.audienceSyncId);
  });
  // M11: workflow wake-ups are delayed jobs too, so poll every second.
  await boss.work('workflow.run', { pollingIntervalSeconds: 1, batchSize: 10 }, workflowRunJob);
  return ['workflow.run', 'ads.conversion', 'ads.audience', 'lease.renewal', 'unit.hold.expire', 'msg.broadcast', 'email.campaign', 'whatsapp.event', 'whatsapp.media', 'whatsapp.bot', 'telephony.event', 'call.insta', 'queue.scrub', 'lead.ingest', 'lead.sla', 'lead.route', 'reminder.tick', 'digest.daily', 'lead.score', 'lead.score.nightly', 'system.ping', 'notifications.deliver', 'media.process', 'match.listing', 'match.requirement', 'import.run'];
}

/** Cron schedules. Handlers for these queues arrive in later milestones; scheduling is opt-in until then. */
export async function registerSchedules(boss: PgBoss, enabled: QueueName[]): Promise<void> {
  for (const [name, s] of Object.entries(SCHEDULES)) {
    if (s && enabled.includes(name as QueueName)) await boss.schedule(name, s.cron, null, { tz: s.tz });
  }
}
