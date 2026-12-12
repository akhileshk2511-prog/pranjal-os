'use server';
// Staff actions on channel partners and co-brokers: add one, and move their status (approve, suspend, reinstate).
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { phoneKey } from '@/modules/leads/capture-schema';
import { canMove, PARTNER_STATUS_LABEL, validReraAgentNumber, type PartnerStatus } from './rules';

const kindSchema = z.enum(['channel_partner', 'co_broker']);
const statusSchema = z.enum(['invited', 'kyc_pending', 'active', 'suspended']);

export const addPartner = action(
  {
    module: 'partners',
    perm: 'create',
    input: z.object({
      kind: kindSchema,
      firmName: z.string().trim().min(2).max(120),
      contactName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(10).max(20),
      email: z.string().trim().email().max(160).optional().or(z.literal('')),
      reraNumber: z.string().trim().max(20).optional().or(z.literal('')),
    }),
    audit: { action: 'create', entityType: 'partners' },
    tags: ['partners'],
  },
  async ({ tx, session, input, setAudit }) => {
    const key = phoneKey(input.phone);
    if (!key) throw new ActionError('Enter a valid 10 digit mobile number', { phone: ['Invalid number'] });
    if (!validReraAgentNumber(input.reraNumber)) throw new ActionError('RERA agent numbers look like A51800012345', { reraNumber: ['Check the number'] });
    const [existing] = (await tx.execute(sql`
      select id from contacts where phone_normalized = ${key} and deleted_at is null limit 1`)) as unknown as { id: string }[];
    let contactId = existing?.id;
    if (contactId) {
      const [taken] = (await tx.execute(sql`select firm_name as "firmName" from partners where contact_id = ${contactId} and deleted_at is null limit 1`)) as unknown as { firmName: string }[];
      if (taken) throw new ActionError(`This number is already on ${taken.firmName}`);
      await tx.execute(sql`update contacts set roles = array(select distinct unnest(roles || array['partner']::contact_role[])), updated_at = now() where id = ${contactId}`);
    } else {
      const [first, ...rest] = input.contactName.split(/\s+/);
      const [c] = (await tx.execute(sql`
        insert into contacts (organisation_id, full_name, first_name, last_name, company_name, primary_phone, phone_normalized, primary_email, roles, created_by)
        values (${session.orgId}, ${input.contactName}, ${first ?? null}, ${rest.join(' ') || null}, ${input.firmName}, ${`+91${key}`}, ${key},
          ${input.email || null}, array['partner']::contact_role[], ${session.userId})
        returning id`)) as unknown as { id: string }[];
      contactId = c!.id;
    }
    const [p] = (await tx.execute(sql`
      insert into partners (organisation_id, kind, contact_id, firm_name, rera_number, status, manager_user_id, created_by)
      values (${session.orgId}, ${input.kind}, ${contactId}, ${input.firmName}, ${input.reraNumber?.toUpperCase() || null}, 'invited', ${session.userId}, ${session.userId})
      returning id`)) as unknown as { id: string }[];
    setAudit({ entityId: p!.id, summary: `Added ${input.firmName}` });
    return { id: p!.id };
  },
);

export const setPartnerStatus = action(
  {
    module: 'partners',
    perm: 'approve',
    input: z.object({ id: z.string().uuid(), status: statusSchema }),
    audit: { action: 'update', entityType: 'partners' },
    tags: ['partners'],
  },
  async ({ tx, input, setAudit }) => {
    const [p] = (await tx.execute(sql`select id, firm_name as "firmName", status::text as status from partners where id = ${input.id} and deleted_at is null for update`)) as unknown as { id: string; firmName: string; status: PartnerStatus }[];
    if (!p) throw new ActionError('Partner not found');
    if (!canMove(p.status, input.status)) throw new ActionError(`A ${PARTNER_STATUS_LABEL[p.status].toLowerCase()} partner cannot move to ${PARTNER_STATUS_LABEL[input.status].toLowerCase()}`);
    await tx.execute(sql`
      update partners set status = ${input.status}, updated_at = now(),
        onboarded_at = case when ${input.status} = 'active' and onboarded_at is null then now() else onboarded_at end,
        portal_enabled = case when ${input.status} = 'active' then true when ${input.status} = 'suspended' then false else portal_enabled end
      where id = ${input.id}`);
    setAudit({ entityId: p.id, summary: `${p.firmName}: ${PARTNER_STATUS_LABEL[p.status]} to ${PARTNER_STATUS_LABEL[input.status]}`, changes: { status: { from: p.status, to: input.status } } });
    return { status: input.status };
  },
);
