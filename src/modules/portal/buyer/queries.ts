// Buyer side of the tenant/buyer portal: shortlist, visits, bookings with demands, payments, documents.
// Everything is pinned to the signed-in contact (directly or through their leads); RLS pins the org.
import 'server-only';
import { sql } from 'drizzle-orm';
import { pgArray } from '@/modules/outbound/sql';
import { withOrg, type Tx } from '@/db/client';
import { publicMediaUrl } from '@/integrations/storage';
import { listingPath } from '@/modules/site/urls';
import type { PortalViewer } from '../tenant/viewer';
import { demandBalance, type DemandLike } from './service';

export interface ShortlistItem {
  listingId: string;
  code: string;
  path: string | null;
  title: string;
  listingType: string;
  pricePaise: number | null;
  rentPaise: number | null;
  bhk: number | null;
  market: string | null;
  available: boolean;
  sharedAt: string;
  coverUrl: string | null;
}

export interface PortalVisit {
  id: string;
  code: string;
  status: string;
  start: string;
  end: string | null;
  place: string | null;
  agent: string | null;
  agentPhone: string | null;
  listings: string[];
  rescheduleToken: string | null;
}

export interface PortalDemand {
  id: string;
  code: string;
  label: string;
  dueDate: string | null;
  amountPaise: number;
  gstPaise: number;
  interestPaise: number;
  paidPaise: number;
  balancePaise: number;
  status: string;
}

export interface PortalBooking {
  id: string;
  code: string;
  status: string;
  project: string;
  unit: string;
  agreementValuePaise: number;
  bookingAmountPaise: number;
  confirmedAt: string | null;
  esignStatus: string | null;
  costSheetId: string | null;
  demands: PortalDemand[];
  duePaise: number;
  paidPaise: number;
}

export interface PortalPayment {
  id: string;
  amountPaise: number;
  mode: string;
  status: string;
  receivedAt: string | null;
  reference: string | null;
  receiptCode: string | null;
  bookingCode: string | null;
  leaseCode: string | null;
}

export interface PortalDocument {
  id: string;
  kind: string;
  label: string;
  numberMasked: string | null;
  status: string;
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

export async function myBookingIds(tx: Tx, contactId: string): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select b.id from bookings b left join leads l on l.id = b.lead_id
    where b.deleted_at is null and b.status <> 'draft'
      and (l.contact_id = ${contactId}
        or exists (select 1 from booking_applicants ba where ba.booking_id = b.id and ba.contact_id = ${contactId} and ba.deleted_at is null))
    order by b.created_at desc limit 20`);
  return rows.map((r) => r.id);
}

export async function shortlist(v: PortalViewer, limit = 60): Promise<ShortlistItem[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{
      listing_id: string; code: string; slug: string | null; property_type: string; mm_slug: string | null; title: string; listing_type: string; price_paise: string | null; rent: string | null;
      bhk: number | null; market: string | null; status: string; is_published: boolean; shared_at: string; cover: string | null;
    }>(sql`
      select distinct on (l.id) l.id as listing_id, l.code, l.slug, l.property_type::text as property_type, mm.slug as mm_slug, l.title, l.listing_type::text as listing_type, l.price_paise, l.rent_paise_monthly as rent,
        l.bhk, mm.name as market, l.status::text as status, l.is_published, t.created_at as shared_at,
        (select m.storage_key from listing_media lm join media m on m.id = lm.media_id
          where lm.listing_id = l.id and lm.deleted_at is null and lm.role = 'photo' and m.is_public
          order by lm.is_cover desc, lm.position asc limit 1) as cover
      from tracked_links t
      join listings l on l.id = t.listing_id and l.deleted_at is null
      left join micro_markets mm on mm.id = l.micro_market_id
      left join leads ld on ld.id = t.lead_id
      where t.deleted_at is null and (t.contact_id = ${v.contactId} or ld.contact_id = ${v.contactId})
      order by l.id, t.created_at desc`);
    return rows
      .map((r) => ({
        listingId: r.listing_id,
        code: r.code,
        path: r.is_published && r.slug && r.mm_slug ? listingPath({ propertyType: r.property_type, localitySlug: r.mm_slug, slug: r.slug }) : null,
        title: r.title,
        listingType: r.listing_type,
        pricePaise: r.price_paise === null ? null : n(r.price_paise),
        rentPaise: r.rent === null ? null : n(r.rent),
        bhk: r.bhk,
        market: r.market,
        available: r.status === 'available',
        sharedAt: iso(r.shared_at)!,
        coverUrl: r.cover ? publicMediaUrl(r.cover) : null,
      }))
      .sort((a, b) => b.sharedAt.localeCompare(a.sharedAt))
      .slice(0, limit);
  });
}

export async function myVisits(v: PortalViewer, limit = 30): Promise<PortalVisit[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{
      id: string; code: string; status: string; scheduled_start: string; scheduled_end: string | null; meeting_point: string | null; agent: string | null;
      agent_phone: string | null; reschedule_token: string | null; listings: string[] | null;
    }>(sql`
      select vi.id, vi.code, vi.status::text as status, vi.scheduled_start, vi.scheduled_end, vi.meeting_point, u.full_name as agent, u.phone as agent_phone,
        vi.reschedule_token,
        (select array_agg(l.title order by vl.sequence) from visit_listings vl join listings l on l.id = vl.listing_id where vl.visit_id = vi.id and vl.deleted_at is null) as listings
      from visits vi
      left join leads ld on ld.id = vi.lead_id
      left join users u on u.id = vi.agent_user_id
      where vi.deleted_at is null and (vi.contact_id = ${v.contactId} or ld.contact_id = ${v.contactId})
      order by vi.scheduled_start desc limit ${limit}`);
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      start: iso(r.scheduled_start)!,
      end: iso(r.scheduled_end),
      place: r.meeting_point,
      agent: r.agent,
      agentPhone: r.agent_phone,
      listings: r.listings ?? [],
      rescheduleToken: ['requested', 'scheduled', 'confirmed'].includes(r.status) ? r.reschedule_token : null,
    }));
  });
}

export async function myBookings(v: PortalViewer, today = new Date().toISOString().slice(0, 10)): Promise<PortalBooking[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const ids = await myBookingIds(tx, v.contactId);
    if (!ids.length) return [];
    const [rows, dem] = await Promise.all([
      tx.execute<{
        id: string; code: string; status: string; project: string; unit_number: string; tower: string | null; agreement_value_paise: string; booking_amount_paise: string;
        confirmed_at: string | null; esign_status: string | null; cost_sheet_id: string | null;
      }>(sql`
        select b.id, b.code, b.status::text as status, p.name as project, u.unit_number, t.name as tower, b.agreement_value_paise, b.booking_amount_paise,
          b.confirmed_at, b.esign_status::text as esign_status, b.cost_sheet_id
        from bookings b join projects p on p.id = b.project_id join units u on u.id = b.unit_id left join towers t on t.id = u.tower_id
        where b.id = any(${pgArray(ids)}::uuid[])`),
      tx.execute<{
        id: string; booking_id: string; code: string; label: string | null; due_date: string | null; amount_paise: string; gst_paise: string; interest_paise: string;
        status: string; paid: string | null;
      }>(sql`
        select d.id, d.booking_id, d.code, coalesce(ps.name, d.code) as label, d.due_date::text as due_date, d.amount_paise, d.gst_paise, d.interest_paise, d.status::text as status,
          (select sum(p.amount_paise) from payments p where p.demand_id = d.id and p.deleted_at is null and p.status = 'cleared') as paid
        from demands d left join payment_plan_stages ps on ps.id = d.plan_stage_id
        where d.booking_id = any(${pgArray(ids)}::uuid[]) and d.deleted_at is null and d.status not in ('draft', 'cancelled')
        order by d.due_date nulls last, d.code`),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => {
        const demands: PortalDemand[] = dem
          .filter((d) => d.booking_id === r.id)
          .map((d) => {
            const like: DemandLike = { amountPaise: n(d.amount_paise), gstPaise: n(d.gst_paise), interestPaise: n(d.interest_paise), paidPaise: n(d.paid), status: d.status };
            return { id: d.id, code: d.code, label: d.label ?? d.code, dueDate: d.due_date, ...like, balancePaise: demandBalance(like), status: d.status };
          });
        return {
          id: r.id,
          code: r.code,
          status: r.status,
          project: r.project,
          unit: r.tower ? `${r.tower} ${r.unit_number}` : r.unit_number,
          agreementValuePaise: n(r.agreement_value_paise),
          bookingAmountPaise: n(r.booking_amount_paise),
          confirmedAt: iso(r.confirmed_at),
          esignStatus: r.esign_status,
          costSheetId: r.cost_sheet_id,
          demands,
          duePaise: demands.filter((d) => d.dueDate !== null && d.dueDate <= today).reduce((s, d) => s + d.balancePaise, 0),
          paidPaise: demands.reduce((s, d) => s + d.paidPaise, 0),
        };
      });
  });
}

export async function myPayments(v: PortalViewer, limit = 60): Promise<PortalPayment[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const bookingIds = await myBookingIds(tx, v.contactId);
    const rows = await tx.execute<{
      id: string; amount_paise: string; mode: string; status: string; received_at: string | null; reference: string | null; receipt: string | null; booking: string | null; lease: string | null;
    }>(sql`
      select p.id, p.amount_paise, p.mode::text as mode, p.status::text as status, p.received_at, p.reference,
        (select r.code from receipts r where r.payment_id = p.id and r.deleted_at is null limit 1) as receipt, b.code as booking, l.code as lease
      from payments p left join bookings b on b.id = p.booking_id left join leases l on l.id = p.lease_id
      where p.deleted_at is null and (p.contact_id = ${v.contactId} or p.booking_id = any(${pgArray(bookingIds)}::uuid[]))
      order by p.received_at desc nulls last limit ${limit}`);
    return rows.map((r) => ({
      id: r.id,
      amountPaise: n(r.amount_paise),
      mode: r.mode,
      status: r.status,
      receivedAt: iso(r.received_at),
      // Only the last 4 characters of a cheque or UTR reference are shown.
      reference: r.reference ? `XXXX${r.reference.slice(-4)}` : null,
      receiptCode: r.receipt,
      bookingCode: r.booking,
      leaseCode: r.lease,
    }));
  });
}

export async function myDocuments(v: PortalViewer): Promise<PortalDocument[]> {
  return withOrg({ orgId: v.orgId, userId: null }, async (tx) => {
    const rows = await tx.execute<{ id: string; kind: string; number_masked: string | null; status: string }>(sql`
      select id, kind::text as kind, number_masked, status::text as status from kyc_documents
      where contact_id = ${v.contactId} and deleted_at is null order by created_at desc limit 30`);
    const LABEL: Record<string, string> = { pan: 'PAN card', aadhaar: 'Aadhaar', passport: 'Passport', photo: 'Photograph', address_proof: 'Address proof', oci: 'OCI card' };
    return rows.map((r) => ({ id: r.id, kind: r.kind, label: LABEL[r.kind] ?? r.kind.replace(/_/g, ' '), numberMasked: r.number_masked, status: r.status }));
  });
}

/** Whether a finance document belongs to this contact (used by the portal PDF route). */
export async function ownsFinanceDoc(tx: Tx, contactId: string, kind: 'demand' | 'receipt' | 'booking-form' | 'cost-sheet', id: string): Promise<boolean> {
  const bookingIds = await myBookingIds(tx, contactId);
  let rows: { ok: number }[] = [];
  if (kind === 'demand') rows = await tx.execute<{ ok: number }>(sql`select 1 as ok from demands where id = ${id} and booking_id = any(${pgArray(bookingIds)}::uuid[]) and status not in ('draft', 'cancelled')`);
  else if (kind === 'receipt')
    rows = await tx.execute<{ ok: number }>(sql`select 1 as ok from payments where id = ${id} and status = 'cleared' and (contact_id = ${contactId} or booking_id = any(${pgArray(bookingIds)}::uuid[]))`);
  else if (kind === 'booking-form') rows = bookingIds.includes(id) ? [{ ok: 1 }] : [];
  else rows = await tx.execute<{ ok: number }>(sql`select 1 as ok from bookings where cost_sheet_id = ${id} and id = any(${pgArray(bookingIds)}::uuid[])`);
  return rows.length > 0;
}
