// Money reads: demands, payments, commissions, invoices, expenses, pricing. Org-scoped through withOrg (RLS).
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { billToOf } from '@/modules/commissions/engine';
import { istToday } from '@/modules/bookings/service';
import { delayInterest } from './money';

const rows = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T[]> => (await tx.execute(q)) as unknown as T[];
const ctx = (s: Session) => ({ orgId: s.orgId, userId: s.userId });

export interface DemandRow {
  id: string;
  code: string;
  bookingId: string;
  bookingCode: string;
  customer: string;
  unit: string;
  stage: string | null;
  amountPaise: number;
  gstPaise: number;
  interestPaise: number;
  paidPaise: number;
  dueDate: string;
  status: string;
  sentChannels: string[];
}

export async function listDemands(s: Session, filter: 'open' | 'overdue' | 'all' = 'open'): Promise<DemandRow[]> {
  const today = istToday();
  return withOrg(ctx(s), async (tx) => {
    const r = await rows<Omit<DemandRow, 'interestPaise'> & { interest: number }>(tx, sql`
      select d.id, d.code, d.booking_id as "bookingId", b.code as "bookingCode", d.due_date::text as "dueDate", d.status, d.sent_channels as "sentChannels",
        coalesce((select c.full_name from booking_applicants a join contacts c on c.id = a.contact_id where a.booking_id = b.id and a.is_primary limit 1), '') as customer,
        p.name || ', ' || t.name || ' ' || u.unit_number as unit, s.name as stage,
        d.amount_paise::float8 as "amountPaise", d.gst_paise::float8 as "gstPaise", d.interest_paise::float8 as interest,
        coalesce((select sum(x.amount_paise) from payments x where x.demand_id = d.id and x.status = 'cleared' and x.deleted_at is null), 0)::float8 as "paidPaise"
      from demands d join bookings b on b.id = d.booking_id join projects p on p.id = b.project_id join units u on u.id = b.unit_id join towers t on t.id = u.tower_id
      left join payment_plan_stages s on s.id = d.plan_stage_id
      where d.deleted_at is null
        ${filter === 'open' ? sql`and d.status not in ('paid','cancelled')` : filter === 'overdue' ? sql`and d.status not in ('paid','cancelled') and d.due_date < ${today}` : sql``}
      order by d.due_date, d.code limit 300`);
    return r.map(({ interest, ...d }) => {
      const unpaid = Math.max(0, d.amountPaise + d.gstPaise - d.paidPaise);
      const live = d.status !== 'paid' && d.status !== 'cancelled' ? delayInterest(unpaid, d.dueDate, today) : 0;
      return { ...d, status: d.status !== 'paid' && d.status !== 'cancelled' && d.dueDate < today && d.paidPaise === 0 ? 'overdue' : d.status, interestPaise: Math.max(interest, live) };
    });
  });
}

export interface PaymentRow {
  id: string;
  bookingId: string | null;
  bookingCode: string | null;
  customer: string | null;
  amountPaise: number;
  gstPaise: number;
  mode: string;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  receipt: string | null;
  demand: string | null;
}

export async function listPayments(s: Session): Promise<PaymentRow[]> {
  return withOrg(ctx(s), (tx) =>
    rows<PaymentRow>(tx, sql`
      select x.id, x.booking_id as "bookingId", b.code as "bookingCode", c.full_name as customer, x.amount_paise::float8 as "amountPaise", x.gst_paise::float8 as "gstPaise",
        x.mode, x.reference, x.status, x.received_at as "receivedAt", r.code as receipt, d.code as demand
      from payments x left join bookings b on b.id = x.booking_id left join contacts c on c.id = x.contact_id
      left join receipts r on r.payment_id = x.id left join demands d on d.id = x.demand_id
      where x.deleted_at is null order by x.created_at desc limit 200`),
  );
}

export interface CommissionRow {
  id: string;
  beneficiary: string;
  who: string | null;
  bookingId: string | null;
  bookingCode: string | null;
  label: string;
  amountPaise: number;
  tdsPaise: number;
  status: string;
  invoiceCode: string | null;
  dueDate: string | null;
}

export async function listCommissions(s: Session): Promise<CommissionRow[]> {
  return withOrg(ctx(s), (tx) =>
    rows<CommissionRow>(tx, sql`
      select c.id, c.beneficiary, coalesce(u.full_name, pa.firm_name, case when c.beneficiary = 'firm' then 'Firm brokerage' end) as who,
        c.booking_id as "bookingId", b.code as "bookingCode", coalesce(p.name || ', ' || t.name || ' ' || un.unit_number, 'Deal') as label,
        c.amount_paise::float8 as "amountPaise", c.tds_paise::float8 as "tdsPaise", c.status, i.code as "invoiceCode", c.due_date::text as "dueDate"
      from commissions c left join users u on u.id = c.user_id left join partners pa on pa.id = c.partner_id
      left join bookings b on b.id = c.booking_id left join projects p on p.id = b.project_id left join units un on un.id = b.unit_id left join towers t on t.id = un.tower_id
      left join invoices i on i.id = c.invoice_id
      where c.deleted_at is null and c.status <> 'cancelled' order by c.created_at desc limit 500`),
  );
}

export interface InvoiceRow {
  id: string;
  code: string;
  billTo: string | null;
  issueDate: string;
  dueDate: string | null;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  status: string;
}

export async function listInvoices(s: Session): Promise<InvoiceRow[]> {
  return withOrg(ctx(s), async (tx) => {
    const r = await rows<Omit<InvoiceRow, 'billTo'> & { lines: { label: string; amountPaise: number }[]; bill: string | null }>(tx, sql`
      select i.id, i.code, i.issue_date::text as "issueDate", i.due_date::text as "dueDate", i.subtotal_paise::float8 as "subtotalPaise",
        (i.cgst_paise + i.sgst_paise + i.igst_paise)::float8 as "taxPaise", i.total_paise::float8 as "totalPaise", i.status, i.lines,
        coalesce(c.full_name, pa.firm_name) as bill
      from invoices i left join contacts c on c.id = i.bill_to_contact_id left join partners pa on pa.id = i.bill_to_partner_id
      where i.deleted_at is null order by i.issue_date desc, i.code desc limit 200`);
    return r.map(({ lines, bill, ...x }) => ({ ...x, billTo: bill ?? billToOf(lines).billTo }));
  });
}

export interface ExpenseRow {
  id: string;
  category: string;
  vendor: string | null;
  amountPaise: number;
  gstPaise: number;
  incurredOn: string;
  note: string | null;
  linkedTo: string | null;
}

export async function listExpenses(s: Session): Promise<ExpenseRow[]> {
  return withOrg(ctx(s), (tx) =>
    rows<ExpenseRow>(tx, sql`
      select e.id, e.category, e.vendor, e.amount_paise::float8 as "amountPaise", e.gst_paise::float8 as "gstPaise", e.incurred_on::text as "incurredOn", e.note,
        coalesce('Deal ' || d.code, 'Listing ' || l.code, 'Campaign ' || c.name) as "linkedTo"
      from expenses e left join deals d on d.id = e.deal_id left join listings l on l.id = e.listing_id left join campaigns c on c.id = e.campaign_id
      where e.deleted_at is null order by e.incurred_on desc, e.created_at desc limit 300`),
  );
}

export interface PricingProject {
  id: string;
  name: string;
  schemes: { id: string; name: string; baseRatePaisePerSqft: number; parkingPaise: number | null; floorRiseRules: { fromFloor: number; paisePerSqftPerFloor: number }[]; plcRules: { key: string; label: string; paisePerSqft?: number; fixedPaise?: number }[]; otherCharges: { key: string; label: string; fixedPaise?: number; percent?: number; gstPercent?: number }[]; isActive: boolean }[];
  plans: { id: string; name: string; kind: string; isActive: boolean; stages: { sequence: number; name: string; percent: number; trigger: string; daysOffset: number | null; milestone: string | null }[] }[];
  milestones: { id: string; name: string; plannedDate: string | null; achieved: boolean }[];
  banks: { id: string; label: string; purpose: string; bankName: string; accountNumberMasked: string }[];
}

export async function pricingOverview(s: Session): Promise<PricingProject[]> {
  return withOrg(ctx(s), async (tx) => {
    const ps = await rows<{ id: string; name: string }>(tx, sql`select id, name from projects where deleted_at is null order by name`);
    const schemes = await rows<PricingProject['schemes'][number] & { project_id: string }>(tx, sql`
      select id, project_id, name, base_rate_paise_per_sqft::float8 as "baseRatePaisePerSqft", parking_paise::float8 as "parkingPaise",
        floor_rise_rules as "floorRiseRules", plc_rules as "plcRules", other_charges as "otherCharges", is_active as "isActive"
      from pricing_schemes where deleted_at is null order by created_at`);
    const plans = await rows<{ id: string; project_id: string; name: string; kind: string; is_active: boolean; stages: PricingProject['plans'][number]['stages'] }>(tx, sql`
      select pl.id, pl.project_id, pl.name, pl.kind, pl.is_active,
        coalesce((select json_agg(json_build_object('sequence', st.sequence, 'name', st.name, 'percent', st.percent, 'trigger', st.trigger, 'daysOffset', st.days_offset, 'milestone', m.name) order by st.sequence)
          from payment_plan_stages st left join construction_milestones m on m.id = st.milestone_id where st.plan_id = pl.id and st.deleted_at is null), '[]') as stages
      from payment_plans pl where pl.deleted_at is null order by pl.name`);
    const ms = await rows<{ id: string; project_id: string; name: string; planned: string | null; achieved: boolean }>(tx, sql`
      select id, project_id, name, planned_date::text as planned, achieved_at is not null as achieved from construction_milestones where deleted_at is null order by sequence`);
    const banks = await rows<PricingProject['banks'][number] & { project_id: string | null }>(tx, sql`
      select id, project_id, label, purpose, bank_name as "bankName", account_number_masked as "accountNumberMasked" from bank_accounts where deleted_at is null and is_active order by purpose`);
    return ps.map((p) => ({
      id: p.id,
      name: p.name,
      schemes: schemes.filter((x) => x.project_id === p.id).map((x) => ({ id: x.id, name: x.name, baseRatePaisePerSqft: x.baseRatePaisePerSqft, parkingPaise: x.parkingPaise, floorRiseRules: x.floorRiseRules, plcRules: x.plcRules, otherCharges: x.otherCharges, isActive: x.isActive })),
      plans: plans.filter((x) => x.project_id === p.id).map((x) => ({ id: x.id, name: x.name, kind: x.kind, isActive: x.is_active, stages: x.stages.map((st) => ({ ...st, percent: Number(st.percent) })) })),
      milestones: ms.filter((m) => m.project_id === p.id).map((m) => ({ id: m.id, name: m.name, plannedDate: m.planned, achieved: m.achieved })),
      banks: banks.filter((b) => b.project_id === p.id || b.project_id === null).map((b) => ({ id: b.id, label: b.label, purpose: b.purpose, bankName: b.bankName, accountNumberMasked: b.accountNumberMasked })),
    }));
  });
}
