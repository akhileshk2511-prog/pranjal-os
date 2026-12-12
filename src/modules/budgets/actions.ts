'use server';
// Budget requests (F11.7): ask for campaign budget, approve or reject with the approval chain.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { formatINR } from '@/lib/format';
import { approverFor, canDecide } from './rules';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const requestBudget = action(
  {
    module: 'ads', perm: 'create',
    input: z.object({ campaignId: z.uuid().nullable().default(null), amountPaise: z.number().int().min(1000_00).max(10_00_00_000_00), periodStart: day, periodEnd: day, justification: z.string().trim().min(5).max(1000) })
      .refine((v) => v.periodEnd >= v.periodStart, { message: 'The period ends before it starts', path: ['periodEnd'] }),
    audit: { action: 'create', entityType: 'budget_requests' }, tags: ['budgets'],
  },
  async ({ tx, session, input, setAudit }) => {
    const [b] = (await tx.execute(sql`
      insert into budget_requests (organisation_id, campaign_id, amount_paise, period_start, period_end, justification, requested_by, created_by, updated_by)
      values (${session.orgId}, ${input.campaignId}, ${input.amountPaise}, ${input.periodStart}::date, ${input.periodEnd}::date, ${input.justification}, ${session.userId}, ${session.userId}, ${session.userId})
      returning id`)) as unknown as { id: string }[];
    const [a] = (await tx.execute(sql`
      insert into approval_requests (organisation_id, kind, entity_type, entity_id, requested_by, payload, created_by)
      values (${session.orgId}, 'budget', 'budget_requests', ${b!.id}, ${session.userId}, ${JSON.stringify({ amountPaise: input.amountPaise, approver: approverFor(input.amountPaise) })}::jsonb, ${session.userId})
      returning id`)) as unknown as { id: string }[];
    await tx.execute(sql`update budget_requests set approval_request_id = ${a!.id} where id = ${b!.id}`);
    setAudit({ entityId: b!.id, summary: `Budget request ${formatINR(input.amountPaise)}` });
    return { id: b!.id, approver: approverFor(input.amountPaise) };
  },
);

export const decideBudget = action(
  {
    module: 'ads', perm: 'approve', input: z.object({ id: z.uuid(), decision: z.enum(['approved', 'rejected']), note: z.string().trim().max(500).nullable().default(null) }),
    audit: { action: 'approve', entityType: 'budget_requests' }, tags: ['budgets'],
  },
  async ({ tx, session, input, setAudit }) => {
    const [b] = (await tx.execute(sql`
      select id, status, amount_paise::float8 as "amountPaise", requested_by as "requestedBy", campaign_id as "campaignId", approval_request_id as "approvalId"
      from budget_requests where id = ${input.id} and deleted_at is null for update`)) as unknown as { id: string; status: string; amountPaise: number; requestedBy: string; campaignId: string | null; approvalId: string | null }[];
    if (!b) throw new ActionError('Budget request not found');
    if (b.status !== 'pending') throw new ActionError(`This request is already ${b.status}`);
    const ok = canDecide(session.roleKey, b.requestedBy === session.userId, b.amountPaise);
    if (!ok.ok) throw new ActionError(ok.reason);
    await tx.execute(sql`update budget_requests set status = ${input.decision}, updated_by = ${session.userId}, updated_at = now() where id = ${b.id}`);
    if (b.approvalId) await tx.execute(sql`update approval_requests set status = ${input.decision}, approver_id = ${session.userId}, note = ${input.note}, decided_at = now(), updated_at = now() where id = ${b.approvalId}`);
    if (input.decision === 'approved' && b.campaignId) await tx.execute(sql`update campaigns set budget_paise = coalesce(budget_paise, 0) + ${b.amountPaise}, updated_at = now() where id = ${b.campaignId}`);
    setAudit({ entityId: b.id, summary: `${input.decision === 'approved' ? 'Approved' : 'Rejected'} ${formatINR(b.amountPaise)}` });
    return { id: b.id, status: input.decision };
  },
);
