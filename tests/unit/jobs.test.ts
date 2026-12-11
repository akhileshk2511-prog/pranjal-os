import { describe, expect, it } from 'vitest';
import { QUEUE_NAMES, SCHEDULES } from '@/lib/jobs/queues';

describe('queue registry', () => {
  it('has unique, pg-boss safe queue names', () => {
    expect(new Set(QUEUE_NAMES).size).toBe(QUEUE_NAMES.length);
    for (const q of QUEUE_NAMES) expect(q).toMatch(/^[\w.\-/]+$/);
  });

  it('includes every queue from architecture.md section 10', () => {
    for (const q of ['lead.ingest', 'lead.route', 'lead.sla', 'match.listing', 'digest.daily', 'webhook.deliver', 'cache.revalidate']) {
      expect(QUEUE_NAMES).toContain(q);
    }
  });

  it('schedules crons in IST', () => {
    expect(SCHEDULES['digest.daily']).toEqual({ cron: '30 8 * * *', tz: 'Asia/Kolkata' });
    for (const s of Object.values(SCHEDULES)) expect(s?.tz).toBe('Asia/Kolkata');
  });
});
