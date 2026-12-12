'use server';
// Conversions screen actions: retry a failed delivery, or send a lead's milestone by hand.
import { sql } from 'drizzle-orm';
import { after } from 'next/server';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { enqueue } from '@/lib/jobs';
import { CONVERSION_EVENTS } from './rules';
import { recordConversions } from './service';

export const retryConversion = action(
  { module: 'ads', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'update', entityType: 'conversion_events' }, tags: ['conversions'] },
  async ({ tx, session, input, setAudit }) => {
    const [r] = (await tx.execute(sql`update conversion_events set status = 'pending', error = null, updated_at = now() where id = ${input.id} and status = 'failed' returning id`)) as unknown as { id: string }[];
    if (!r) throw new ActionError('Only failed events can be sent again');
    setAudit({ entityId: r.id, summary: 'Conversion queued again' });
    after(() => enqueue('ads.conversion', { orgId: session.orgId, conversionEventId: r.id }, { retryLimit: 5, retryDelay: 30 }));
    return r;
  },
);

export const sendLeadConversion = action(
  {
    module: 'ads', perm: 'create',
    input: z.object({ leadCode: z.string().trim().toUpperCase(), event: z.enum(Object.keys(CONVERSION_EVENTS) as [keyof typeof CONVERSION_EVENTS, ...(keyof typeof CONVERSION_EVENTS)[]]), platforms: z.array(z.enum(['meta', 'google'])).min(1).optional() }),
    audit: { action: 'send', entityType: 'conversion_events' }, tags: ['conversions'],
  },
  async ({ tx, session, input, setAudit }) => {
    const [lead] = (await tx.execute(sql`select id from leads where code = ${input.leadCode} and deleted_at is null`)) as unknown as { id: string }[];
    if (!lead) throw new ActionError('No lead with that code');
    const r = await recordConversions(tx, session.orgId, { event: input.event, leadId: lead.id, refId: `manual.${lead.id}`, platforms: input.platforms });
    if (!r.pending.length && !r.skipped && !r.duplicates) throw new ActionError('This lead did not come from Meta or Google ads. Pick a platform to send anyway.');
    setAudit({ entityId: lead.id, summary: `${CONVERSION_EVENTS[input.event].label}: ${r.pending.length} queued, ${r.skipped} skipped for consent` });
    after(async () => {
      for (const id of r.pending) await enqueue('ads.conversion', { orgId: session.orgId, conversionEventId: id }, { retryLimit: 5, retryDelay: 30 });
    });
    return r;
  },
);
