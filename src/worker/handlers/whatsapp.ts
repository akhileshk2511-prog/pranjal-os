// whatsapp.event: mock receipts and replies, plus retries of webhook events that failed inline.
import type { Job } from 'pg-boss';
import { enqueue } from '@/lib/jobs';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { MessageNotReadyError, processWhatsAppEvent } from '@/modules/messaging/processor';

const MAX_ATTEMPTS = 6;

/** Never throws: one bad event must not re-run the batch. Early receipts are re-queued on their own. */
export async function whatsappEvent(jobs: Job<QueuePayloads['whatsapp.event']>[]): Promise<void> {
  for (const job of jobs) {
    try {
      await processWhatsAppEvent(job.data.event);
    } catch (err) {
      const attempt = (job.data.attempt ?? 0) + 1;
      if (!(err instanceof MessageNotReadyError)) console.error('[whatsapp] event failed', job.data.event.type, err);
      if (attempt < MAX_ATTEMPTS) await enqueue('whatsapp.event', { event: job.data.event, attempt }, { startAfter: attempt, retryLimit: 0 });
    }
  }
}

/** whatsapp.media: fetch customers' files. It re-queues itself, so nothing throws here. */
export async function whatsappMedia(jobs: Job<QueuePayloads['whatsapp.media']>[]): Promise<void> {
  const { fetchInboundMedia } = await import('@/modules/whatsapp/media');
  for (const job of jobs) await fetchInboundMedia(job.data).catch((err: unknown) => console.error('[whatsapp] file job failed', err));
}

/** whatsapp.bot: one answer attempt per message. A failure leaves the chat for the team, never a second try. */
export async function whatsappBot(jobs: Job<QueuePayloads['whatsapp.bot']>[]): Promise<void> {
  const { runBot } = await import('@/modules/whatsapp/bot');
  for (const job of jobs) await runBot(job.data).catch((err: unknown) => console.error('[whatsapp] bot failed', err));
}
