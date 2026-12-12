// Staff view of channel partners and co-brokers: list with registrations and commission totals, and one partner's detail.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { effectiveOutcome, type RegistrationOutcome } from '@/modules/portal/partner/service';
import type { PartnerKind, PartnerStatus } from './rules';

export interface PartnerRow {
  id: string;
  kind: PartnerKind;
  firmName: string;
  contactName: string;
  phone: string | null;
  reraNumber: string | null;
  status: PartnerStatus;
  tier: string | null;
  managerName: string | null;
  portalEnabled: boolean;
  registrations: number;
  protectedNow: number;
  converted: number;
  sharedListings: number;
  outstandingPaise: number;
  paidPaise: number;
  createdAt: string;
}

export interface PartnerSummary {
  partners: number;
  active: number;
  registrations: number;
  protectedNow: number;
  outstandingPaise: number;
  paidPaise: number;
}

export async function partnerList(s: Session, kind: PartnerKind): Promise<{ rows: PartnerRow[]; summary: PartnerSummary }> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select p.id, p.kind::text as kind, p.firm_name as "firmName", c.full_name as "contactName", c.primary_phone as phone,
        p.rera_number as "reraNumber", p.status::text as status, p.tier, u.full_name as "managerName", p.portal_enabled as "portalEnabled",
        p.created_at as "createdAt",
        (select count(*)::int from partner_registrations r where r.partner_id = p.id and r.deleted_at is null) as registrations,
        (select count(*)::int from partner_registrations r where r.partner_id = p.id and r.deleted_at is null
           and r.outcome in ('submitted', 'accepted') and r.protection_until > now()) as "protectedNow",
        (select count(*)::int from partner_registrations r where r.partner_id = p.id and r.deleted_at is null and r.outcome = 'converted') as converted,
        (select count(*)::int from partner_listing_shares sh where sh.deleted_at is null and (sh.partner_id = p.id or sh.visibility = 'network')) as "sharedListings",
        coalesce((select sum(cm.amount_paise) from commissions cm where cm.partner_id = p.id and cm.deleted_at is null and cm.status in ('due', 'invoiced')), 0)::bigint as "outstandingPaise",
        coalesce((select sum(cm.amount_paise) from commissions cm where cm.partner_id = p.id and cm.deleted_at is null and cm.status in ('paid', 'settled')), 0)::bigint as "paidPaise"
      from partners p
      join contacts c on c.id = p.contact_id
      left join users u on u.id = p.manager_user_id
      where p.deleted_at is null and p.kind = ${kind}
      order by (p.status = 'active') desc, p.firm_name
      limit 500`)) as unknown as (Omit<PartnerRow, 'outstandingPaise' | 'paidPaise' | 'createdAt'> & { outstandingPaise: string | number; paidPaise: string | number; createdAt: Date | string })[];
    const out: PartnerRow[] = rows.map((r) => ({
      ...r,
      outstandingPaise: Number(r.outstandingPaise),
      paidPaise: Number(r.paidPaise),
      createdAt: new Date(r.createdAt).toISOString(),
    }));
    const summary: PartnerSummary = {
      partners: out.length,
      active: out.filter((r) => r.status === 'active').length,
      registrations: out.reduce((a, r) => a + r.registrations, 0),
      protectedNow: out.reduce((a, r) => a + r.protectedNow, 0),
      outstandingPaise: out.reduce((a, r) => a + r.outstandingPaise, 0),
      paidPaise: out.reduce((a, r) => a + r.paidPaise, 0),
    };
    return { rows: out, summary };
  });
}

export interface PartnerRegistrationRow {
  id: string;
  clientName: string;
  leadCode: string | null;
  projectName: string | null;
  listingCode: string | null;
  outcome: RegistrationOutcome;
  protectionUntil: string | null;
  createdAt: string;
}

export interface PartnerCommissionRow {
  id: string;
  status: string;
  amountPaise: number;
  dueDate: string | null;
  bookingRef: string | null;
}

export interface PartnerPayoutRow {
  id: string;
  status: string;
  amountPaise: number;
  tdsPaise: number;
  paidAt: string | null;
  reference: string | null;
}

export interface PartnerSharedListing {
  code: string;
  title: string;
  visibility: string;
  splitPercent: number | null;
}

export interface PartnerDetail {
  partner: PartnerRow & { email: string | null; gstin: string | null; panMasked: string | null; notes: string | null; onboardedAt: string | null };
  registrations: PartnerRegistrationRow[];
  commissions: PartnerCommissionRow[];
  payouts: PartnerPayoutRow[];
  listings: PartnerSharedListing[];
}

export async function partnerDetail(s: Session, id: string, kind: PartnerKind): Promise<PartnerDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const list = await partnerList(s, kind);
  const base = list.rows.find((r) => r.id === id);
  if (!base) return null;
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const [extra] = (await tx.execute(sql`
      select c.primary_email as email, p.gstin, p.pan_masked as "panMasked", p.notes, p.onboarded_at as "onboardedAt"
      from partners p join contacts c on c.id = p.contact_id where p.id = ${id}`)) as unknown as { email: string | null; gstin: string | null; panMasked: string | null; notes: string | null; onboardedAt: Date | null }[];
    const regs = (await tx.execute(sql`
      select r.id, c.full_name as "clientName", l.code as "leadCode", pr.name as "projectName", li.code as "listingCode",
        r.outcome::text as outcome, r.protection_until as "protectionUntil", r.created_at as "createdAt"
      from partner_registrations r
      join contacts c on c.id = r.contact_id
      left join leads l on l.id = r.lead_id
      left join projects pr on pr.id = r.project_id
      left join listings li on li.id = r.listing_id
      where r.partner_id = ${id} and r.deleted_at is null
      order by r.created_at desc limit 200`)) as unknown as { id: string; clientName: string; leadCode: string | null; projectName: string | null; listingCode: string | null; outcome: RegistrationOutcome; protectionUntil: Date | null; createdAt: Date }[];
    const comms = (await tx.execute(sql`
      select cm.id, cm.status::text as status, cm.amount_paise as "amountPaise", cm.due_date as "dueDate", b.code as "bookingRef"
      from commissions cm left join bookings b on b.id = cm.booking_id
      where cm.partner_id = ${id} and cm.deleted_at is null
      order by cm.created_at desc limit 200`)) as unknown as { id: string; status: string; amountPaise: string | number; dueDate: string | Date | null; bookingRef: string | null }[];
    const pays = (await tx.execute(sql`
      select id, status::text as status, amount_paise as "amountPaise", tds_paise as "tdsPaise", paid_at as "paidAt", reference
      from payouts where partner_id = ${id} and deleted_at is null order by created_at desc limit 100`)) as unknown as { id: string; status: string; amountPaise: string | number; tdsPaise: string | number; paidAt: Date | null; reference: string | null }[];
    const listings = (await tx.execute(sql`
      select l.code, l.title, sh.visibility::text as visibility, sh.split_percent as "splitPercent"
      from partner_listing_shares sh join listings l on l.id = sh.listing_id
      where sh.deleted_at is null and l.deleted_at is null and (sh.partner_id = ${id} or sh.visibility = 'network')
      order by l.code limit 100`)) as unknown as { code: string; title: string; visibility: string; splitPercent: string | number | null }[];
    const now = new Date();
    return {
      partner: {
        ...base,
        email: extra?.email ?? null,
        gstin: extra?.gstin ?? null,
        panMasked: extra?.panMasked ?? null,
        notes: extra?.notes ?? null,
        onboardedAt: extra?.onboardedAt ? new Date(extra.onboardedAt).toISOString() : null,
      },
      registrations: regs.map((r) => ({
        ...r,
        outcome: effectiveOutcome(r.outcome, r.protectionUntil, now),
        protectionUntil: r.protectionUntil ? new Date(r.protectionUntil).toISOString() : null,
        createdAt: new Date(r.createdAt).toISOString(),
      })),
      commissions: comms.map((c) => ({ ...c, amountPaise: Number(c.amountPaise), dueDate: c.dueDate ? new Date(c.dueDate).toISOString() : null })),
      payouts: pays.map((p) => ({ ...p, amountPaise: Number(p.amountPaise), tdsPaise: Number(p.tdsPaise), paidAt: p.paidAt ? new Date(p.paidAt).toISOString() : null })),
      listings: listings.map((l) => ({ ...l, splitPercent: l.splitPercent == null ? null : Number(l.splitPercent) })),
    };
  });
}
