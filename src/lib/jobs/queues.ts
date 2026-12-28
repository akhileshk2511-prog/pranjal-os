// Typed registry of every pg-boss queue (architecture.md section 10).
// Payload types start loose for queues not built yet; tighten them in the milestone that implements each queue.

export interface ToastPayload {
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
}

export interface QueuePayloads {
  'system.ping': { orgId: string; userId: string; sentAt: number };
  'notifications.deliver': { orgId: string; userId: string; toast: ToastPayload; notificationId?: string };
  'lead.ingest': { orgId: string; source: string; payload: Record<string, unknown> };
  'lead.route': { orgId: string; leadId: string };
  'lead.sla': { orgId: string; leadId: string; level: number };
  'lead.ack': { orgId: string; leadId: string };
  'lead.score': { orgId: string; leadId: string };
  'lead.score.nightly': Record<string, never>;
  'match.listing': { orgId: string; listingId: string };
  'match.requirement': { orgId: string; requirementId: string };
  'notify.send': { orgId: string; userId: string; notificationId: string };
  'reminder.tick': Record<string, never>;
  'digest.daily': Record<string, never>;
  'lease.renewal': Record<string, never>;
  'deposit.statement': { orgId: string; leaseId: string };
  'msg.send': { orgId: string; messageId: string };
  'msg.broadcast': { orgId: string; broadcastId: string };
  'email.campaign': { orgId: string; campaignId: string };
  'call.post': { orgId: string; callId: string };
  'ai.task': { orgId: string; kind: string; input: Record<string, unknown> };
  'import.run': { orgId: string; userId: string; importId: string };
  'export.run': { orgId: string; userId: string; exportId: string };
  'pdf.render': { orgId: string; kind: string; entityId: string };
  'media.process': { orgId: string; mediaId: string };
  'workflow.run': { orgId: string; workflowRunId: string };
  'ads.conversion': { orgId: string; conversionEventId: string };
  'ads.audience': { orgId: string; audienceSyncId: string };
  'portal.syndicate': { orgId: string; listingId: string };
  'report.scheduled': { orgId: string; scheduleId: string };
  'cache.revalidate': { tags: string[] };
  'webhook.deliver': { orgId: string; deliveryId: string };
  'telephony.event': { event: import('@/integrations/telephony/types').TelephonyEvent; attempt?: number };
  'call.insta': { orgId: string; leadId: string; userId: string };
  'queue.scrub': { orgId: string; queueId: string };
  'whatsapp.event': { event: import('@/integrations/whatsapp/types').WaEvent; attempt?: number };
  /** Fetch a customer's file from WhatsApp. */
  'whatsapp.media': { orgId: string; messageId: string; attempt?: number };
  /** Let the bot answer one inbound message. */
  'whatsapp.bot': { orgId: string; conversationId: string; messageId: string };
  'unit.hold.expire': { orgId: string; unitId: string; holdId: string };
}

export type QueueName = keyof QueuePayloads;

/** Queues that run on a cron schedule (IST). */
export const SCHEDULES: Partial<Record<QueueName, { cron: string; tz: string }>> = {
  'reminder.tick': { cron: '* * * * *', tz: 'Asia/Kolkata' },
  'digest.daily': { cron: '30 8 * * *', tz: 'Asia/Kolkata' },
  'lease.renewal': { cron: '30 7 * * *', tz: 'Asia/Kolkata' },
  'lead.score.nightly': { cron: '15 2 * * *', tz: 'Asia/Kolkata' },
};

export const QUEUE_NAMES = [
  'system.ping', 'notifications.deliver', 'lead.ingest', 'lead.route', 'lead.sla', 'lead.ack',
  'lead.score', 'lead.score.nightly',
  'match.listing', 'match.requirement', 'notify.send', 'reminder.tick', 'digest.daily', 'lease.renewal',
  'deposit.statement', 'msg.send', 'msg.broadcast', 'email.campaign', 'call.post', 'ai.task', 'import.run', 'export.run',
  'pdf.render', 'media.process', 'workflow.run', 'ads.conversion', 'ads.audience', 'portal.syndicate',
  'report.scheduled', 'cache.revalidate', 'webhook.deliver',
  'telephony.event', 'call.insta', 'queue.scrub',
  'whatsapp.event', 'whatsapp.media', 'whatsapp.bot',
  'unit.hold.expire',
] as const satisfies readonly QueueName[];

// Compile-time check that QUEUE_NAMES covers every key of QueuePayloads.
type Missing = Exclude<QueueName, (typeof QUEUE_NAMES)[number]>;
const _exhaustive: Missing extends never ? true : Missing = true;
void _exhaustive;
