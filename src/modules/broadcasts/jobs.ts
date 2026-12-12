// Worker side: run broadcast batches, re-enqueue for throttling, toast the creator when done.
import 'server-only';
import { withOrg } from '@/db/client';
import { enqueue } from '@/lib/jobs';
import { toastUser } from '@/lib/realtime/server';
import { processBroadcastBatch } from './service';

export async function enqueueBroadcast(orgId: string, broadcastId: string, startAfter?: Date): Promise<void> {
  await enqueue('msg.broadcast', { orgId, broadcastId }, { ...(startAfter ? { startAfter } : {}), retryLimit: 2 });
}

export async function runBroadcast(orgId: string, broadcastId: string): Promise<void> {
  const r = await withOrg({ orgId }, (tx) => processBroadcastBatch(tx, broadcastId));
  if (!r.done) {
    await enqueueBroadcast(orgId, broadcastId, r.resumeAt);
    return;
  }
  if (r.userId && (r.sent || r.skipped)) {
    await toastUser(r.userId, { title: `Broadcast "${r.name}" finished`, description: `${r.sent.toLocaleString('en-IN')} sent in the last batch, ${r.skipped} skipped`, tone: 'success' });
  }
}
