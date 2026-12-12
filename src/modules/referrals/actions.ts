'use server';
// Referral tracking (F11.7): give a client a code, link the leads they send, mark the reward paid.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { formatINR } from '@/lib/format';
import { isReferralCode, referralCode } from './code';

export const createReferralCode = action(
  { module: 'campaigns', perm: 'create', input: z.object({ contactId: z.uuid() }), audit: { action: 'create', entityType: 'referrals' }, tags: ['referrals'] },
  async ({ tx, session, input, setAudit }) => {
    const [c] = (await tx.execute(sql`select full_name as name from contacts where id = ${input.contactId} and deleted_at is null`)) as unknown as { name: string }[];
    if (!c) throw new ActionError('Contact not found');
    const [existing] = (await tx.execute(sql`select id, code from referrals where referrer_contact_id = ${input.contactId} and referred_lead_id is null and deleted_at is null limit 1`)) as unknown as { id: string; code: string }[];
    if (existing) return existing;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = referralCode(c.name);
      const [r] = (await tx.execute(sql`
        insert into referrals (organisation_id, referrer_contact_id, code, created_by) values (${session.orgId}, ${input.contactId}, ${code}, ${session.userId})
        on conflict (organisation_id, code) do nothing returning id, code`)) as unknown as { id: string; code: string }[];
      if (r) {
        setAudit({ entityId: r.id, summary: `Referral code ${r.code} for ${c.name}` });
        return r;
      }
    }
    throw new ActionError('Could not create a code, please try again');
  },
);

export const linkReferral = action(
  { module: 'leads', perm: 'edit', input: z.object({ code: z.string().trim().toUpperCase(), leadCode: z.string().trim().toUpperCase() }), audit: { action: 'update', entityType: 'referrals' }, tags: ['referrals'] },
  async ({ tx, session, input, setAudit }) => {
    if (!isReferralCode(input.code)) throw new ActionError('That is not a referral code');
    const [ref] = (await tx.execute(sql`select id, referrer_contact_id as "referrerId", referred_lead_id as "leadId", code from referrals where code = ${input.code} and deleted_at is null`)) as unknown as { id: string; referrerId: string; leadId: string | null; code: string }[];
    if (!ref) throw new ActionError('No referral with that code');
    const [lead] = (await tx.execute(sql`select id, contact_id as "contactId" from leads where code = ${input.leadCode} and deleted_at is null`)) as unknown as { id: string; contactId: string }[];
    if (!lead) throw new ActionError('No lead with that code');
    if (lead.contactId === ref.referrerId) throw new ActionError('People cannot refer themselves');
    let id = ref.id;
    if (ref.leadId && ref.leadId !== lead.id) {
      // A code can bring many friends: each referred lead gets its own row under the same referrer.
      const [n] = (await tx.execute(sql`
        insert into referrals (organisation_id, referrer_contact_id, referred_lead_id, code, created_by)
        values (${session.orgId}, ${ref.referrerId}, ${lead.id}, ${`${ref.code}:${lead.id.slice(-6).toUpperCase()}`}, ${session.userId})
        on conflict (organisation_id, code) do nothing returning id`)) as unknown as { id: string }[];
      if (!n) throw new ActionError('This lead is already linked to that code');
      id = n.id;
    } else {
      await tx.execute(sql`update referrals set referred_lead_id = ${lead.id}, updated_at = now(), updated_by = ${session.userId} where id = ${ref.id}`);
    }
    await tx.execute(sql`update leads set referred_by_contact_id = ${ref.referrerId}, updated_at = now() where id = ${lead.id}`);
    setAudit({ entityId: id, summary: `${input.leadCode} referred by code ${ref.code}` });
    return { id };
  },
);

export const setReferralReward = action(
  { module: 'campaigns', perm: 'approve', input: z.object({ id: z.uuid(), status: z.enum(['none', 'eligible', 'paid']), rewardPaise: z.number().int().min(0).max(10_00_000_00).nullable().default(null) }), audit: { action: 'update', entityType: 'referrals' }, tags: ['referrals'] },
  async ({ tx, session, input, setAudit }) => {
    const [r] = (await tx.execute(sql`
      update referrals set reward_status = ${input.status}, reward_paise = coalesce(${input.rewardPaise}, reward_paise), updated_at = now(), updated_by = ${session.userId}
      where id = ${input.id} and deleted_at is null returning id, code`)) as unknown as { id: string; code: string }[];
    if (!r) throw new ActionError('Referral not found');
    setAudit({ entityId: r.id, summary: `${r.code}: reward ${input.status}${input.rewardPaise ? ` ${formatINR(input.rewardPaise)}` : ''}` });
    return r;
  },
);
