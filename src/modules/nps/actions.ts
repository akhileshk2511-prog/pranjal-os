'use server';
// Send NPS surveys from the CRM: to one contact, or to everyone whose site visit finished in the last 7 days.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { sendSurvey } from './service';

export const sendNpsSurvey = action(
  { module: 'campaigns', perm: 'create', input: z.object({ leadCode: z.string().trim().toUpperCase().min(3).max(20) }), audit: { action: 'send', entityType: 'feedback_responses' }, tags: ['nps'] },
  async ({ tx, session, input, setAudit }) => {
    const [lead] = (await tx.execute(sql`select id, contact_id as "contactId" from leads where code = ${input.leadCode} and deleted_at is null`)) as unknown as { id: string; contactId: string }[];
    if (!lead) throw new ActionError('No lead with that code');
    const r = await sendSurvey(tx, session.orgId, session.userId, { contactId: lead.contactId, leadId: lead.id });
    if (!r.ok) throw new ActionError(r.reason);
    setAudit({ entityId: r.id, summary: `NPS survey sent on ${r.channel} to ${input.leadCode}` });
    return { id: r.id, channel: r.channel };
  },
);

export const sendNpsToRecentVisits = action(
  { module: 'campaigns', perm: 'create', input: z.object({}), audit: { action: 'send', entityType: 'feedback_responses' }, tags: ['nps'] },
  async ({ tx, session, setAudit }) => {
    const visits = (await tx.execute(sql`
      select distinct on (v.contact_id) v.id, v.contact_id as "contactId", v.lead_id as "leadId" from visits v
      where v.status = 'completed' and v.deleted_at is null and v.check_out_at > now() - interval '7 days'
        and not exists (select 1 from feedback_responses f where f.contact_id = v.contact_id and f.kind = 'nps' and f.created_at > now() - interval '30 days')
      order by v.contact_id, v.check_out_at desc limit 50`)) as unknown as { id: string; contactId: string; leadId: string | null }[];
    let sent = 0;
    const skipped: Record<string, number> = {};
    for (const v of visits) {
      const r = await sendSurvey(tx, session.orgId, session.userId, { contactId: v.contactId, leadId: v.leadId, visitId: v.id });
      if (r.ok) sent++;
      else skipped[r.reason] = (skipped[r.reason] ?? 0) + 1;
    }
    setAudit({ summary: `NPS sent to ${sent} recent visitors` });
    return { sent, skipped };
  },
);
