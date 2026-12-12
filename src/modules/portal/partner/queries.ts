// Partner portal reads. Every query is pinned to the signed-in partner; RLS pins the org.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { publicMediaUrl } from '@/integrations/storage';
import type { PortalViewer } from '../tenant/viewer';
import { effectiveOutcome, maskUnitTitle, passbookTotals, type CommissionStatus, type PassbookTotals, type PayoutStatus, type RegistrationOutcome } from './service';

export interface CoBrokeListing {
  id: string;
  code: string;
  title: string;
  listingType: string;
  bhk: number | null;
  carpetSqft: number | null;
  pricePaise: number | null;
  rentPaise: number | null;
  market: string | null;
  splitPercent: number | null;
  furnishing: string | null;
  coverUrl: string | null;
  agentName: string | null;
}

export interface Registration {
  id: string;
  clientName: string;
  phoneMasked: string;
  target: string | null;
  outcome: RegistrationOutcome;
  protectionUntil: string | null;
  createdAt: string;
  leadCode: string | null;
  note: string | null;
}

export interface PassbookLine {
  id: string;
  label: string;
  amountPaise: number;
  tdsPaise: number;
  gstPaise: number;
  status: CommissionStatus;
  dueDate: string | null;
  payoutRef: string | null;
}

export interface Payout {
  id: string;
  amountPaise: number;
  tdsPaise: number;
  status: PayoutStatus;
  paidAt: string | null;
  reference: string | null;
  createdAt: string;
}

export interface PartnerProfile {
  firmName: string;
  kind: 'co_broker' | 'channel_partner';
  reraNumber: string | null;
  status: string;
  managerName: string | null;
  managerPhone: string | null;
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

function mask(phone: string | null): string {
  if (!phone) return '';
  const d = phone.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 2)}XXX XX${d.slice(7)}` : 'XXXXX';
}

function requirePartner(v: PortalViewer): string {
  if (!v.partnerId) throw new Error('Not a partner account');
  return v.partnerId;
}

export async function partnerProfile(v: PortalViewer): Promise<PartnerProfile | null> {
  const pid = requirePartner(v);
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{ firm_name: string; kind: 'co_broker' | 'channel_partner'; rera_number: string | null; status: string; manager: string | null; manager_phone: string | null }>(sql`
      select p.firm_name, p.kind, p.rera_number, p.status::text as status, u.full_name as manager, u.phone as manager_phone
      from partners p left join users u on u.id = p.manager_user_id
      where p.id = ${pid} and p.deleted_at is null limit 1`);
    const r = rows[0];
    return r ? { firmName: r.firm_name, kind: r.kind, reraNumber: r.rera_number, status: r.status, managerName: r.manager, managerPhone: r.manager_phone } : null;
  });
}

/** Listings shared with the whole network or with this partner. Unit numbers and owner details are never included. */
export async function coBrokeListings(v: PortalViewer, opts: { type?: 'rent' | 'sale'; q?: string; limit?: number } = {}): Promise<CoBrokeListing[]> {
  const pid = requirePartner(v);
  const typeSql =
    opts.type === 'rent' ? sql`and l.listing_type in ('rent', 'lease')` : opts.type === 'sale' ? sql`and l.listing_type not in ('rent', 'lease')` : sql``;
  const q = opts.q?.trim().slice(0, 60);
  const qSql = q ? sql`and (l.title ilike ${'%' + q + '%'} or l.code ilike ${'%' + q + '%'} or mm.name ilike ${'%' + q + '%'})` : sql``;
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{
      id: string; code: string; title: string; listing_type: string; bhk: number | null; carpet_sqft: number | null; price_paise: string | null;
      rent_paise_monthly: string | null; market: string | null; split: string | null; furnishing: string | null; cover: string | null; agent: string | null;
    }>(sql`
      select distinct on (l.id) l.id, l.code, l.title, l.listing_type::text, l.bhk, l.carpet_sqft, l.price_paise, l.rent_paise_monthly,
        mm.name as market, s.split_percent as split, l.furnishing::text as furnishing, u.full_name as agent,
        (select m.storage_key from listing_media lm join media m on m.id = lm.media_id
          where lm.listing_id = l.id and lm.deleted_at is null and lm.role = 'photo' and m.is_public
          order by lm.is_cover desc, lm.position asc limit 1) as cover
      from partner_listing_shares s
      join listings l on l.id = s.listing_id and l.deleted_at is null and l.status = 'available'
      left join micro_markets mm on mm.id = l.micro_market_id
      left join users u on u.id = l.agent_user_id
      where s.deleted_at is null
        and (s.visibility = 'network' or (s.visibility = 'selected_partners' and s.partner_id = ${pid}))
        ${typeSql} ${qSql}
      order by l.id, s.partner_id nulls last
      limit ${Math.min(opts.limit ?? 60, 200)}`);
    return rows
      .map((r) => ({
        id: r.id,
        code: r.code,
        title: maskUnitTitle(r.title),
        listingType: r.listing_type,
        bhk: r.bhk,
        carpetSqft: r.carpet_sqft,
        pricePaise: r.price_paise === null ? null : n(r.price_paise),
        rentPaise: r.rent_paise_monthly === null ? null : n(r.rent_paise_monthly),
        market: r.market,
        splitPercent: r.split === null ? null : Number(r.split),
        furnishing: r.furnishing,
        coverUrl: r.cover ? publicMediaUrl(r.cover) : null,
        agentName: r.agent,
      }))
      .sort((a, b) => a.code.localeCompare(b.code));
  });
}

export async function registrations(v: PortalViewer, limit = 100): Promise<Registration[]> {
  const pid = requirePartner(v);
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{
      id: string; full_name: string | null; primary_phone: string | null; project: string | null; listing: string | null; outcome: RegistrationOutcome;
      protection_until: string | null; created_at: string; lead_code: string | null; note: string | null;
    }>(sql`
      select r.id, c.full_name, c.primary_phone, p.name as project, l.code as listing, r.outcome::text as outcome, r.protection_until, r.created_at,
        ld.code as lead_code, r.note
      from partner_registrations r
      join contacts c on c.id = r.contact_id
      left join projects p on p.id = r.project_id
      left join listings l on l.id = r.listing_id
      left join leads ld on ld.id = r.lead_id
      where r.partner_id = ${pid} and r.deleted_at is null
      order by r.created_at desc limit ${limit}`);
    const now = new Date();
    return rows.map((r) => ({
      id: r.id,
      clientName: r.full_name ?? 'Client',
      phoneMasked: mask(r.primary_phone),
      target: r.project ?? r.listing,
      outcome: effectiveOutcome(r.outcome, r.protection_until, now),
      protectionUntil: iso(r.protection_until),
      createdAt: iso(r.created_at)!,
      leadCode: r.lead_code,
      note: r.note,
    }));
  });
}

export async function passbook(v: PortalViewer): Promise<{ lines: PassbookLine[]; payouts: Payout[]; totals: PassbookTotals }> {
  const pid = requirePartner(v);
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const [lines, pays] = await Promise.all([
      tx.execute<{
        id: string; amount_paise: string; tds_paise: string; gst_paise: string; status: CommissionStatus; due_date: string | null; payout_ref: string | null;
        booking: string | null; unit: string | null; project: string | null; deal: string | null; lease: string | null;
      }>(sql`
        select c.id, c.amount_paise, c.tds_paise, c.gst_paise, c.status::text as status, c.due_date::text as due_date, po.reference as payout_ref,
          b.code as booking, u.unit_number as unit, pr.name as project, d.code as deal, le.code as lease
        from commissions c
        left join bookings b on b.id = c.booking_id
        left join units u on u.id = b.unit_id
        left join projects pr on pr.id = b.project_id
        left join deals d on d.id = c.deal_id
        left join leases le on le.id = c.lease_id
        left join payouts po on po.id = c.payout_id
        where c.partner_id = ${pid} and c.deleted_at is null and c.status <> 'cancelled'
        order by coalesce(c.due_date, c.created_at::date) desc, c.id limit 300`),
      tx.execute<{ id: string; amount_paise: string; tds_paise: string; status: PayoutStatus; paid_at: string | null; reference: string | null; created_at: string }>(sql`
        select id, amount_paise, tds_paise, status::text as status, paid_at, reference, created_at
        from payouts where partner_id = ${pid} and deleted_at is null order by created_at desc limit 100`),
    ]);
    const out: PassbookLine[] = lines.map((r) => ({
      id: r.id,
      label: r.booking ? `${r.project ?? 'Project'} ${r.unit ?? ''} (${r.booking})`.replace(/\s+\(/, ' (') : r.deal ? `Deal ${r.deal}` : r.lease ? `Lease ${r.lease}` : 'Commission',
      amountPaise: n(r.amount_paise),
      tdsPaise: n(r.tds_paise),
      gstPaise: n(r.gst_paise),
      status: r.status,
      dueDate: r.due_date,
      payoutRef: r.payout_ref,
    }));
    return {
      lines: out,
      payouts: pays.map((p) => ({ id: p.id, amountPaise: n(p.amount_paise), tdsPaise: n(p.tds_paise), status: p.status, paidAt: iso(p.paid_at), reference: p.reference, createdAt: iso(p.created_at)! })),
      totals: passbookTotals(out),
    };
  });
}

export interface PartnerHome {
  protectedClients: number;
  thisMonth: number;
  bookings: number;
  listings: number;
  totals: PassbookTotals;
}

export async function partnerHome(v: PortalViewer): Promise<PartnerHome> {
  const pid = requirePartner(v);
  const [counts, book, listings] = await Promise.all([
    withOrg({ orgId: v.orgId, userId: null }, (tx) =>
      tx.execute<{ live: number; month: number; booked: number }>(sql`
        select
          count(*) filter (where outcome = 'accepted' and protection_until > now())::int as live,
          count(*) filter (where created_at >= date_trunc('month', now()))::int as month,
          count(*) filter (where outcome = 'converted')::int as booked
        from partner_registrations where partner_id = ${pid} and deleted_at is null`),
    ),
    passbook(v),
    coBrokeListings(v, { limit: 200 }),
  ]);
  const c = counts[0];
  return { protectedClients: n(c?.live), thisMonth: n(c?.month), bookings: n(c?.booked), listings: listings.length, totals: book.totals };
}

/** Projects the partner can register clients for (published or mandated, not sold out). */
export async function registerTargets(v: PortalViewer): Promise<{ projects: { id: string; name: string }[] }> {
  requirePartner(v);
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{ id: string; name: string }>(sql`
      select id, name from projects where deleted_at is null and status <> 'completed' order by name limit 50`);
    return { projects: rows.map((r) => ({ id: r.id, name: r.name })) };
  });
}
