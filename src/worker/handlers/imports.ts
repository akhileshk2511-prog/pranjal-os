// Worker handler for CSV/XLSX imports (queue import.run).
import type { Job } from 'pg-boss';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { runImport } from '@/modules/imports/server';

export async function importRun(jobs: Job<QueuePayloads['import.run']>[]): Promise<void> {
  for (const job of jobs) {
    const { orgId, userId, importId } = job.data;
    await runImport(orgId, userId, importId);
  }
}
