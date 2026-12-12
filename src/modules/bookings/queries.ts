// Booking reads for the list, the detail page and the new booking form. Org-scoped through withOrg (RLS).
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { approvalSteps, applicantsWithDocs, clearedForBooking, kycForBooking, scheduleFor } from './service';
import { approvalChain, confirmBlockers, kycGaps, type BookingStatus } from './flow';

const rows = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];
const ctx = (s: Session) => ({ orgId: s.orgId, userId: s.userId });

export interface BookingListItem {
  id: string;
  code: string;
  status: BookingStatus;
  project: string;
  unit: string;
  customer: string;
  agreementValuePaise: number;
  receivedPaise: number;
  createdAt: string;
  esignStatus: string;
}

export async function listBookings(s: Session, status?: string): Promise<BookingListItem[]> {
  return withOrg(ctx(s), (tx) =>
    rows<BookingListItem>(tx, sql`
      select b.id, b.code, b.status, p.name as project, t.name || ' ' || u.unit_number as unit,
        coalesce((select c.full_name from booking_applicants a join contacts c on c.id = a.contact_id where a.booking_id = b.id and a.is_primary limit 1), '') as customer,
        coalesce(b.agreement_value_paise, 0)::float8 as "agreementValuePaise",
        coalesce((select sum(amount_paise) from payments x where x.booking_id = b.id and x.status = 'cleared' and x.deleted_at is null), 0)::float8 as "receivedPaise",
        b.created_at as "createdAt", b.esign_status as "esignStatus"
      from bookings b join projects p on p.id = b.project_id join units u on u.id = b.unit_id join towers t on t.id = u.tower_id
      where b.deleted_at is null ${status ? sql`and b.status = ${status}` : sql``}
      order by b.created_at desc limit 200`),
  );
}

export async function bookingDetail(s: Session, id: string) {
  return withOrg(ctx(s), async (tx) => {
    const [b] = await rows<{
      id: string; code: string; status: BookingStatus; esign_status: string; esign_ref: string | null; booking_amount_paise: string | null; agreement_value_paise: string | null;
      project_id: string; project: string; unit_id: string; unit: string; carpet_sqft: string | null; bhk: string | null; floor: number; rera_numbers: string[];
      lead_id: string | null; lead_code: string | null; partner: string | null; plan: string | null; cost_sheet_id: string | null; created_at: string; confirmed_at: string | null; cancel_reason: string | null;
      lines: { key: string; label: string; amountPaise: number; gstPaise: number; bankAccountId?: string }[] | null; discount_paise: string | null; total_paise: string | null;
    }>(tx, sql`
      select b.id, b.code, b.status, b.esign_status, b.esign_ref, b.booking_amount_paise, b.agreement_value_paise,
        p.id as project_id, p.name as project, u.id as unit_id, t.name || ' ' || u.unit_number as unit, u.carpet_sqft, u.bhk, f.number as floor, p.rera_numbers,
        b.lead_id, l.code as lead_code, pa.firm_name as partner, pp.name as plan, b.cost_sheet_id, b.created_at, b.confirmed_at, b.cancel_reason,
        cs.lines, cs.discount_paise, cs.total_paise
      from bookings b join projects p on p.id = b.project_id join units u on u.id = b.unit_id join towers t on t.id = u.tower_id join floors f on f.id = u.floor_id
      left join leads l on l.id = b.lead_id left join partners pa on pa.id = b.channel_partner_id left join payment_plans pp on pp.id = b.payment_plan_id
      left join cost_sheets cs on cs.id = b.cost_sheet_id
      where b.id = ${id} and b.deleted_at is null`);
    if (!b) return null;
    const [applicants, kyc, steps, schedule, cleared, pays, comms, banks] = await Promise.all([
      applicantsWithDocs(tx, id),
      kycForBooking(tx, id),
      approvalSteps(tx, id),
      scheduleFor(tx, id),
      clearedForBooking(tx, id),
      rows<{ id: string; amount_paise: string; gst_paise: string; mode: string; reference: string | null; status: string; received_at: string | null; receipt: string | null; demand: string | null }>(tx, sql`
        select x.id, x.amount_paise, x.gst_paise, x.mode, x.reference, x.status, x.received_at, r.code as receipt, d.code as demand
        from payments x left join receipts r on r.payment_id = x.id left join demands d on d.id = x.demand_id
        where x.booking_id = ${id} and x.deleted_at is null order by x.created_at`),
      rows<{ id: string; beneficiary: string; who: string | null; amount_paise: string; tds_paise: string; status: string }>(tx, sql`
        select c.id, c.beneficiary, coalesce(u.full_name, pa.firm_name) as who, c.amount_paise, c.tds_paise, c.status
        from commissions c left join users u on u.id = c.user_id left join partners pa on pa.id = c.partner_id
        where c.booking_id = ${id} and c.deleted_at is null order by c.beneficiary, c.amount_paise desc`),
      rows<{ id: string; label: string; bank_name: string; account_number_masked: string }>(tx, sql`select id, label, bank_name, account_number_masked from bank_accounts where deleted_at is null`),
    ]);
    const bankName = Object.fromEntries(banks.map((x) => [x.id, `${x.label}, ${x.bank_name} ${x.account_number_masked}`]));
    const av = Number(b.agreement_value_paise ?? 0);
    const discount = Number(b.discount_paise ?? 0);
    return {
      id: b.id,
      code: b.code,
      status: b.status,
      esignStatus: b.esign_status,
      bookingAmountPaise: Number(b.booking_amount_paise ?? 0),
      agreementValuePaise: av,
      project: { id: b.project_id, name: b.project, rera: b.rera_numbers ?? [] },
      unit: { id: b.unit_id, label: b.unit, carpetSqft: Number(b.carpet_sqft ?? 0), bhk: b.bhk === null ? null : Number(b.bhk), floor: b.floor },
      lead: b.lead_id ? { id: b.lead_id, code: b.lead_code ?? '' } : null,
      partner: b.partner,
      plan: b.plan,
      createdAt: new Date(b.created_at).toISOString(),
      confirmedAt: b.confirmed_at ? new Date(b.confirmed_at).toISOString() : null,
      cancelReason: b.cancel_reason,
      costSheet: b.cost_sheet_id
        ? { id: b.cost_sheet_id, lines: (b.lines ?? []).map((l) => ({ ...l, bank: l.bankAccountId ? (bankName[l.bankAccountId] ?? null) : null })), discountPaise: discount, totalPaise: Number(b.total_paise ?? 0) }
        : null,
      applicants,
      kycGaps: kycGaps(applicants),
      kyc: kyc.map((k) => ({ ...k })),
      chain: steps.length ? steps.map((x) => ({ ...x, decidedAt: x.decidedAt ? x.decidedAt.toISOString() : null })) : approvalChain(discount, av).map((role, i) => ({ id: `planned-${i}`, step: i + 1, role, status: 'planned' as const, approverId: null, decidedAt: null, note: null })),
      schedule: schedule.rows,
      clearedPaise: cleared,
      blockers: confirmBlockers({ status: b.status, esignStatus: b.esign_status, bookingAmountPaise: Number(b.booking_amount_paise ?? 0), clearedPaise: cleared }),
      payments: pays.map((x) => ({ id: x.id, amountPaise: Number(x.amount_paise), gstPaise: Number(x.gst_paise), mode: x.mode, reference: x.reference, status: x.status, receivedAt: x.received_at ? new Date(x.received_at).toISOString() : null, receipt: x.receipt, demand: x.demand })),
      commissions: comms.map((c) => ({ id: c.id, beneficiary: c.beneficiary, who: c.who, amountPaise: Number(c.amount_paise), tdsPaise: Number(c.tds_paise), status: c.status })),
    };
  });
}
export type BookingDetail = NonNullable<Awaited<ReturnType<typeof bookingDetail>>>;

export interface NewBookingOptions {
  projects: { id: string; name: string; plans: { id: string; name: string }[]; hasScheme: boolean; units: { id: string; label: string; status: string; holdLeadId: string | null }[] }[];
  partners: { id: string; name: string }[];
}

export async function newBookingOptions(s: Session): Promise<NewBookingOptions> {
  return withOrg(ctx(s), async (tx) => {
    const projects = await rows<{ id: string; name: string; has_scheme: boolean }>(tx, sql`
      select p.id, p.name, exists(select 1 from pricing_schemes ps where ps.project_id = p.id and ps.is_active and ps.deleted_at is null) as has_scheme
      from projects p where p.deleted_at is null order by p.name`);
    const plans = await rows<{ id: string; name: string; project_id: string }>(tx, sql`select id, name, project_id from payment_plans where deleted_at is null and is_active order by name`);
    const units = await rows<{ id: string; label: string; status: string; project_id: string; hold_lead_id: string | null }>(tx, sql`
      select u.id, t.name || ' ' || u.unit_number || coalesce(' (' || u.unit_type || ', ' || u.carpet_sqft::int || ' sq ft carpet)', '') as label,
        case when u.status = 'hold' and (u.hold_expires_at is null or u.hold_expires_at <= now()) then 'available' else u.status::text end as status,
        u.project_id, u.hold_lead_id
      from units u join towers t on t.id = u.tower_id
      where u.deleted_at is null and u.status in ('available','hold')
        and not exists (select 1 from bookings b where b.unit_id = u.id and b.status <> 'cancelled' and b.deleted_at is null)
      order by t.position, t.name, u.unit_number limit 2000`);
    const partners = await rows<{ id: string; name: string }>(tx, sql`select id, firm_name as name from partners where deleted_at is null and kind = 'channel_partner' order by firm_name`);
    return {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        hasScheme: p.has_scheme,
        plans: plans.filter((x) => x.project_id === p.id).map((x) => ({ id: x.id, name: x.name })),
        units: units.filter((u) => u.project_id === p.id).map((u) => ({ id: u.id, label: u.label, status: u.status, holdLeadId: u.hold_lead_id })),
      })),
      partners,
    };
  });
}
