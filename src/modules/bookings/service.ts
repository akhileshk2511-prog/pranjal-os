// Booking, demand, payment and commission operations inside an org-scoped transaction (F10.4 to F10.8).
// Actions, the daily job and the seed all call these, so the rules live in one place.
import 'server-only';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import {
  approvalRequests, bookingApplicants, bookings, commissionRules, commissions, costSheets, demands, kycDocuments,
  paymentPlanStages, paymentPlans, payments, receipts,
} from '@/db/schema';
import type { BuyerProfile } from '@/lib/calculators/stamp-duty';
import { ActionError } from '@/lib/action';
import { canBook, markBooked, releaseBooked, releaseHold, type UnitChange, type UnitStatus } from '@/modules/inventory';
import { computeCommissions, type Rule } from '@/modules/commissions/engine';
import { loadUnit, quote } from '@/modules/cost-sheets/quote';
import { buildSchedule, type PlanStage, type ScheduleRow } from '@/modules/payment-plans/schedule';
import { allocatePayment, delayInterest } from '@/modules/payments/money';
import { nextCode } from './codes';
import { approvalChain, canSign, confirmBlockers, kycGaps, type ApproverRole, type BookingStatus } from './flow';

export const istToday = (now = new Date()): string => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

export interface CreateBookingInput {
  unitId: string;
  leadId: string | null;
  primaryContactId: string;
  coApplicantIds: string[];
  channelPartnerId: string | null;
  paymentPlanId: string;
  discountPaise: number;
  bookingAmountPaise: number;
  buyer: BuyerProfile;
}

export async function createBookingTx(tx: Tx, orgId: string, userId: string | null, i: CreateBookingInput) {
  const unit = await loadUnit(tx, i.unitId);
  if (!unit) throw new ActionError('Unit not found');
  const ok = canBook({ status: unit.status as UnitStatus, holdExpiresAt: unit.holdExpiresAt ? new Date(unit.holdExpiresAt) : null, holdLeadId: unit.holdLeadId }, i.leadId);
  if (!ok.ok) throw new ActionError(`Unit ${unit.unitNumber}: ${ok.error}`);
  const [open] = await tx.select({ code: bookings.code }).from(bookings).where(and(eq(bookings.unitId, unit.id), sql`${bookings.status} <> 'cancelled'`, isNull(bookings.deletedAt)));
  if (open) throw new ActionError(`Unit ${unit.unitNumber} already has booking ${open.code}`);
  const sheet = quote(unit, { discountPaise: i.discountPaise, buyer: i.buyer });
  if (!sheet) throw new ActionError('This project has no active pricing scheme yet');
  const [plan] = await tx.select({ id: paymentPlans.id, projectId: paymentPlans.projectId }).from(paymentPlans).where(and(eq(paymentPlans.id, i.paymentPlanId), isNull(paymentPlans.deletedAt)));
  if (!plan || plan.projectId !== unit.projectId) throw new ActionError('Pick a payment plan of this project');

  const [cs] = await tx
    .insert(costSheets)
    .values({
      organisationId: orgId,
      createdBy: userId,
      unitId: unit.id,
      leadId: i.leadId,
      pricingSchemeId: unit.scheme!.id,
      paymentPlanId: plan.id,
      lines: sheet.lines.map((l) => ({ key: l.key, label: l.label, amountPaise: l.amountPaise, gstPaise: l.gstPaise, ...(l.bankAccountId ? { bankAccountId: l.bankAccountId } : {}) })),
      discountPaise: sheet.discountPaise,
      totalPaise: sheet.totalPaise,
      validUntil: new Date(Date.now() + 15 * 86_400_000),
    })
    .returning({ id: costSheets.id });

  const code = await nextCode(tx, 'BK');
  const [b] = await tx
    .insert(bookings)
    .values({
      organisationId: orgId,
      createdBy: userId,
      code,
      projectId: unit.projectId,
      unitId: unit.id,
      leadId: i.leadId,
      channelPartnerId: i.channelPartnerId,
      status: 'kyc_pending',
      bookingAmountPaise: i.bookingAmountPaise,
      agreementValuePaise: sheet.agreementValuePaise,
      costSheetId: cs!.id,
      paymentPlanId: plan.id,
    })
    .returning();
  const applicants = [i.primaryContactId, ...i.coApplicantIds.filter((c) => c !== i.primaryContactId)];
  await tx.insert(bookingApplicants).values(
    applicants.map((contactId, idx) => ({ organisationId: orgId, createdBy: userId, bookingId: b!.id, contactId, isPrimary: idx === 0, sharePercent: Math.round((100 / applicants.length) * 100) / 100 })),
  );
  await projectCommissionsTx(tx, orgId, b!.id);
  return { booking: b!, sheet, unit };
}

/** (Re)builds projected commission rows for a booking from the active rules. Leaves moved rows alone. */
export async function projectCommissionsTx(tx: Tx, orgId: string, bookingId: string) {
  const [b] = (await tx.execute<{ agreement_value_paise: string; project_id: string; channel_partner_id: string | null; owner_user_id: string | null; created_by: string | null }>(sql`
    select b.agreement_value_paise, b.project_id, b.channel_partner_id, l.owner_user_id, b.created_by
    from bookings b left join leads l on l.id = b.lead_id where b.id = ${bookingId}`)) as unknown as { agreement_value_paise: string; project_id: string; channel_partner_id: string | null; owner_user_id: string | null; created_by: string | null }[];
  if (!b) return [];
  const moved = await tx.select({ id: commissions.id }).from(commissions).where(and(eq(commissions.bookingId, bookingId), sql`${commissions.status} <> 'projected'`, isNull(commissions.deletedAt)));
  if (moved.length) return [];
  await tx.delete(commissions).where(and(eq(commissions.bookingId, bookingId), eq(commissions.status, 'projected')));
  const rules = (await tx.select().from(commissionRules).where(and(eq(commissionRules.isActive, true), isNull(commissionRules.deletedAt)))) as unknown as Rule[];
  const closer = b.owner_user_id ?? b.created_by;
  const rows = computeCommissions(rules, {
    dealType: 'new_project',
    projectId: b.project_id,
    valuePaise: Number(b.agreement_value_paise),
    partnerId: b.channel_partner_id,
    people: closer ? { closing_agent: closer, listing_agent: closer } : {},
  });
  if (!rows.length) return [];
  return tx
    .insert(commissions)
    .values(rows.map((r) => ({ organisationId: orgId, bookingId, ruleId: r.ruleId, beneficiary: r.beneficiary, userId: r.userId, partnerId: r.partnerId, basePaise: r.basePaise, amountPaise: r.amountPaise, tdsPaise: r.tdsPaise, status: 'projected' as const })))
    .returning({ id: commissions.id });
}

export interface ApprovalStep {
  id: string;
  step: number;
  role: ApproverRole;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approverId: string | null;
  decidedAt: Date | null;
  note: string | null;
}

export async function approvalSteps(tx: Tx, bookingId: string): Promise<ApprovalStep[]> {
  const rows = await tx
    .select()
    .from(approvalRequests)
    .where(and(eq(approvalRequests.entityType, 'bookings'), eq(approvalRequests.entityId, bookingId), isNull(approvalRequests.deletedAt)))
    .orderBy(asc(approvalRequests.createdAt));
  return rows
    .filter((r) => r.status !== 'cancelled')
    .map((r) => ({ id: r.id, step: Number(r.payload.step ?? 0), role: r.payload.role as ApproverRole, status: r.status, approverId: r.approverId, decidedAt: r.decidedAt, note: r.note }))
    .sort((a, b) => a.step - b.step);
}

export async function applicantsWithDocs(tx: Tx, bookingId: string) {
  return (await tx.execute<{ contactId: string; name: string; isPrimary: boolean; docs: string[] }>(sql`
    select a.contact_id as "contactId", c.full_name as name, a.is_primary as "isPrimary",
      coalesce(array_agg(k.kind::text) filter (where k.id is not null and k.status <> 'rejected'), '{}') as docs
    from booking_applicants a join contacts c on c.id = a.contact_id
    left join kyc_documents k on k.contact_id = a.contact_id and k.deleted_at is null and (k.booking_id = a.booking_id or k.booking_id is null)
    where a.booking_id = ${bookingId} and a.deleted_at is null
    group by a.contact_id, c.full_name, a.is_primary order by a.is_primary desc, c.full_name`)) as unknown as { contactId: string; name: string; isPrimary: boolean; docs: string[] }[];
}

export async function submitForApprovalTx(tx: Tx, orgId: string, userId: string, bookingId: string) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update');
  if (!b) throw new ActionError('Booking not found');
  if (b.status !== 'kyc_pending' && b.status !== 'draft') throw new ActionError('This booking is already past KYC');
  const gaps = kycGaps(await applicantsWithDocs(tx, bookingId));
  if (gaps.length) throw new ActionError(`KYC missing: ${gaps.map((g) => `${g.name} (${g.missing.join(', ')})`).join('; ')}`);
  const [cs] = await tx.select({ discount: costSheets.discountPaise }).from(costSheets).where(eq(costSheets.id, b.costSheetId!));
  const chain = approvalChain(cs?.discount ?? 0, b.agreementValuePaise ?? 0);
  await tx.update(approvalRequests).set({ status: 'cancelled', updatedAt: new Date() }).where(and(eq(approvalRequests.entityType, 'bookings'), eq(approvalRequests.entityId, bookingId), eq(approvalRequests.status, 'pending')));
  await tx.insert(approvalRequests).values(
    chain.map((role, idx) => ({ organisationId: orgId, kind: (idx === 0 && (cs?.discount ?? 0) === 0 ? 'booking' : 'discount') as 'booking' | 'discount', entityType: 'bookings', entityId: bookingId, requestedBy: userId, payload: { step: idx + 1, role, discountPaise: cs?.discount ?? 0 } })),
  );
  await tx.update(bookings).set({ status: 'pending_approval', updatedBy: userId, updatedAt: new Date() }).where(eq(bookings.id, bookingId));
  return chain;
}

export async function decideApprovalTx(tx: Tx, session: { userId: string; roleKey: string }, bookingId: string, decision: 'approve' | 'reject', note: string | null) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update');
  if (!b || b.status !== 'pending_approval') throw new ActionError('This booking is not waiting for approval');
  const steps = await approvalSteps(tx, bookingId);
  const current = steps.find((s) => s.status === 'pending');
  if (!current) throw new ActionError('No approval step is open');
  if (!canSign(session.roleKey, current.role)) throw new ActionError(`Step ${current.step} needs a ${current.role === 'director' ? 'director' : 'sales manager'}`);
  const now = new Date();
  await tx.update(approvalRequests).set({ status: decision === 'approve' ? 'approved' : 'rejected', approverId: session.userId, decidedAt: now, note, updatedAt: now }).where(eq(approvalRequests.id, current.id));
  if (decision === 'reject') {
    await tx.update(approvalRequests).set({ status: 'cancelled', updatedAt: now }).where(and(eq(approvalRequests.entityType, 'bookings'), eq(approvalRequests.entityId, bookingId), eq(approvalRequests.status, 'pending')));
    await tx.update(bookings).set({ status: 'kyc_pending', updatedBy: session.userId, updatedAt: now }).where(eq(bookings.id, bookingId));
    return { status: 'kyc_pending' as BookingStatus, done: true };
  }
  const last = steps.every((s) => s.id === current.id || s.status === 'approved');
  if (last) {
    await tx.update(bookings).set({ status: 'approved', approvedBy: session.userId, approvedAt: now, updatedBy: session.userId, updatedAt: now }).where(eq(bookings.id, bookingId));
    return { status: 'approved' as BookingStatus, done: true };
  }
  return { status: 'pending_approval' as BookingStatus, done: false };
}

export async function clearedForBooking(tx: Tx, bookingId: string): Promise<number> {
  const [r] = await tx.select({ s: sql<string>`coalesce(sum(${payments.amountPaise}), 0)` }).from(payments).where(and(eq(payments.bookingId, bookingId), eq(payments.status, 'cleared'), isNull(payments.deletedAt)));
  return Number(r?.s ?? 0);
}

export async function confirmBookingTx(tx: Tx, orgId: string, userId: string, bookingId: string, today = istToday()) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update');
  if (!b) throw new ActionError('Booking not found');
  const blockers = confirmBlockers({ status: b.status, esignStatus: b.esignStatus, bookingAmountPaise: b.bookingAmountPaise, clearedPaise: await clearedForBooking(tx, bookingId) });
  if (blockers.length) throw new ActionError(blockers.join('. '));
  let change: UnitChange;
  try {
    change = await markBooked(tx, b.unitId, { leadId: b.leadId });
  } catch (e) {
    throw new ActionError(e instanceof Error ? e.message : 'Unit could not be booked');
  }
  const now = new Date();
  await tx.update(bookings).set({ status: 'confirmed', confirmedAt: now, updatedBy: userId, updatedAt: now }).where(eq(bookings.id, bookingId));
  await tx.update(commissions).set({ status: 'due', dueDate: today, updatedAt: now }).where(and(eq(commissions.bookingId, bookingId), eq(commissions.status, 'projected')));
  const raised = await raiseDueDemandsTx(tx, orgId, bookingId, today);
  await applyUnallocatedTx(tx, bookingId);
  return { raised, change };
}

export async function cancelBookingTx(tx: Tx, userId: string, bookingId: string, reason: string) {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for('update');
  if (!b) throw new ActionError('Booking not found');
  if (b.status === 'cancelled') return;
  const now = new Date();
  await tx.update(bookings).set({ status: 'cancelled', cancelledAt: now, cancelReason: reason, updatedBy: userId, updatedAt: now }).where(eq(bookings.id, bookingId));
  await tx.update(commissions).set({ status: 'cancelled', updatedAt: now }).where(and(eq(commissions.bookingId, bookingId), inArray(commissions.status, ['projected', 'due'])));
  await tx.update(demands).set({ status: 'cancelled', updatedAt: now }).where(and(eq(demands.bookingId, bookingId), inArray(demands.status, ['draft', 'raised', 'sent', 'overdue'])));
  await tx.update(approvalRequests).set({ status: 'cancelled', updatedAt: now }).where(and(eq(approvalRequests.entityType, 'bookings'), eq(approvalRequests.entityId, bookingId), eq(approvalRequests.status, 'pending')));
  if (b.status === 'confirmed') return releaseBooked(tx, b.unitId);
  return (await releaseHold(tx, b.unitId, 'cancelled'))?.change ?? null;
}

/** Payment plan schedule for a booking with what has been raised and paid against each stage. */
export async function scheduleFor(tx: Tx, bookingId: string, today = istToday()) {
  const [b] = (await tx.execute<{ payment_plan_id: string; agreement_value_paise: string; booked_on: string; agreement_date: string | null; possession_date: string | null; project_id: string; gst: string | null; status: string }>(sql`
    select b.payment_plan_id, b.agreement_value_paise, (b.created_at at time zone 'Asia/Kolkata')::date::text as booked_on,
      null::text as agreement_date, p.possession_date::text as possession_date, b.project_id, b.status,
      (select (l->>'gstPaise')::bigint from cost_sheets cs, jsonb_array_elements(cs.lines) l where cs.id = b.cost_sheet_id and l->>'key' = 'base') as gst
    from bookings b join projects p on p.id = b.project_id where b.id = ${bookingId}`)) as unknown as { payment_plan_id: string; agreement_value_paise: string; booked_on: string; agreement_date: string | null; possession_date: string | null; project_id: string; gst: string | null; status: string }[];
  if (!b) return { rows: [] as (ScheduleRow & { demand: DemandLite | null })[], gstPercent: 0 };
  const stages = (await tx.select().from(paymentPlanStages).where(and(eq(paymentPlanStages.planId, b.payment_plan_id), isNull(paymentPlanStages.deletedAt)))) as unknown as PlanStage[];
  const ms = (await tx.execute<{ id: string; planned: string | null; achieved: string | null }>(sql`
    select id, planned_date::text as planned, (achieved_at at time zone 'Asia/Kolkata')::date::text as achieved
    from construction_milestones where project_id = ${b.project_id} and deleted_at is null`)) as unknown as { id: string; planned: string | null; achieved: string | null }[];
  const av = Number(b.agreement_value_paise);
  const gstPercent = av > 0 ? Math.round((Number(b.gst ?? 0) / av) * 1000) / 10 : 0;
  const rows = buildSchedule(stages, av, gstPercent, {
    bookingDate: b.booked_on,
    agreementDate: b.agreement_date,
    possessionDate: b.possession_date,
    milestones: Object.fromEntries(ms.map((m) => [m.id, { plannedDate: m.planned, achievedOn: m.achieved }])),
  });
  const ds = await demandsFor(tx, bookingId, today);
  return { rows: rows.map((r) => ({ ...r, demand: ds.find((d) => d.planStageId === r.stageId) ?? null })), gstPercent };
}

export interface DemandLite {
  id: string;
  code: string;
  planStageId: string | null;
  amountPaise: number;
  gstPaise: number;
  interestPaise: number;
  paidPaise: number;
  dueDate: string;
  status: string;
  sentChannels: string[];
}

export async function demandsFor(tx: Tx, bookingId: string, today = istToday()): Promise<DemandLite[]> {
  const rows = (await tx.execute<{ id: string; code: string; plan_stage_id: string | null; amount_paise: string; gst_paise: string; interest_paise: string; due_date: string; status: string; sent_channels: string[]; paid: string }>(sql`
    select d.id, d.code, d.plan_stage_id, d.amount_paise, d.gst_paise, d.interest_paise, d.due_date::text as due_date, d.status, d.sent_channels,
      coalesce((select sum(p.amount_paise) from payments p where p.demand_id = d.id and p.status = 'cleared' and p.deleted_at is null), 0) as paid
    from demands d where d.booking_id = ${bookingId} and d.deleted_at is null order by d.due_date, d.code`)) as unknown as { id: string; code: string; plan_stage_id: string | null; amount_paise: string; gst_paise: string; interest_paise: string; due_date: string; status: string; sent_channels: string[]; paid: string }[];
  return rows.map((r) => {
    const amount = Number(r.amount_paise);
    const gst = Number(r.gst_paise);
    const paid = Number(r.paid);
    const unpaid = Math.max(0, amount + gst - paid);
    const live = r.status !== 'paid' && r.status !== 'cancelled' ? delayInterest(unpaid, r.due_date, today) : 0;
    return { id: r.id, code: r.code, planStageId: r.plan_stage_id, amountPaise: amount, gstPaise: gst, interestPaise: Math.max(Number(r.interest_paise), live), paidPaise: paid, dueDate: r.due_date, status: r.status, sentChannels: r.sent_channels ?? [] };
  });
}

/** Raises a demand for every triggered stage that has none yet. */
export async function raiseDueDemandsTx(tx: Tx, orgId: string, bookingId: string, today = istToday()): Promise<number> {
  const { rows } = await scheduleFor(tx, bookingId, today);
  const [b] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, bookingId));
  if (b?.status !== 'confirmed') return 0;
  const banks = (await tx.execute<{ id: string }>(sql`
    select ba.id from bank_accounts ba join bookings b on b.id = ${bookingId}
    where ba.deleted_at is null and ba.is_active and ba.purpose in ('rera_escrow','collection') and (ba.project_id = b.project_id or ba.project_id is null)
    order by (ba.purpose = 'rera_escrow') desc, (ba.project_id is null) limit 1`)) as unknown as { id: string }[];
  let n = 0;
  for (const r of rows) {
    if (!r.triggered || r.demand || !r.dueDate) continue;
    const code = await nextCode(tx, 'DM');
    await tx.insert(demands).values({ organisationId: orgId, code, bookingId, planStageId: r.stageId, amountPaise: r.amountPaise, gstPaise: r.gstPaise, dueDate: r.dueDate, status: 'raised', bankAccountId: banks[0]?.id ?? null });
    n++;
  }
  return n;
}

/** Cleared booking payments with no demand go to the earliest open demands. */
export async function applyUnallocatedTx(tx: Tx, bookingId: string) {
  const loose = await tx.select().from(payments).where(and(eq(payments.bookingId, bookingId), isNull(payments.demandId), eq(payments.status, 'cleared'), isNull(payments.deletedAt))).orderBy(asc(payments.createdAt));
  if (!loose.length) return;
  for (const p of loose) {
    // Booking money belongs to the earliest plan stage (the on-booking instalment), not the earliest due date.
    const [open] = (await tx.execute<{ id: string }>(sql`
      select d.id from demands d left join payment_plan_stages s on s.id = d.plan_stage_id
      where d.booking_id = ${bookingId} and d.deleted_at is null and d.status not in ('paid','cancelled')
      order by s.sequence nulls last, d.due_date limit 1`)) as unknown as { id: string }[];
    if (!open) return;
    await tx.update(payments).set({ demandId: open.id, updatedAt: new Date() }).where(eq(payments.id, p.id));
    await refreshDemandStatusTx(tx, open.id);
  }
}

export async function refreshDemandStatusTx(tx: Tx, demandId: string, today = istToday()) {
  const [d] = await tx.select().from(demands).where(eq(demands.id, demandId));
  if (!d || d.status === 'cancelled') return;
  const [p] = await tx.select({ s: sql<string>`coalesce(sum(${payments.amountPaise}), 0)` }).from(payments).where(and(eq(payments.demandId, demandId), eq(payments.status, 'cleared'), isNull(payments.deletedAt)));
  const paid = Number(p?.s ?? 0);
  const owed = d.amountPaise + d.gstPaise + d.interestPaise;
  const status = paid >= owed ? 'paid' : paid > 0 ? 'partially_paid' : d.dueDate < today ? 'overdue' : d.sentAt ? 'sent' : 'raised';
  if (status !== d.status) await tx.update(demands).set({ status, updatedAt: new Date() }).where(eq(demands.id, demandId));
}

export interface RecordPaymentInput {
  bookingId: string;
  demandId: string | null;
  amountPaise: number;
  mode: 'upi' | 'neft' | 'rtgs' | 'imps' | 'cheque' | 'cash' | 'card' | 'gateway';
  reference: string | null;
  receivedOn: string;
  bankAccountId: string | null;
}

/** Electronic payments clear at once; cheques wait for clearing. Cleared payments get a receipt. */
export async function recordPaymentTx(tx: Tx, orgId: string, userId: string | null, i: RecordPaymentInput) {
  const [b] = await tx.select({ id: bookings.id, status: bookings.status }).from(bookings).where(eq(bookings.id, i.bookingId));
  if (!b || b.status === 'cancelled') throw new ActionError('Booking not found or cancelled');
  const contact = (await tx.execute<{ contact_id: string }>(sql`select contact_id from booking_applicants where booking_id = ${i.bookingId} and is_primary limit 1`)) as unknown as { contact_id: string }[];
  let gstPaise = 0;
  if (i.demandId) {
    const ds = await demandsFor(tx, i.bookingId, i.receivedOn);
    const d = ds.find((x) => x.id === i.demandId);
    if (!d) throw new ActionError('Demand not found on this booking');
    if (d.interestPaise > 0) await tx.update(demands).set({ interestPaise: d.interestPaise, updatedAt: new Date() }).where(eq(demands.id, d.id));
    const due = { basePaise: d.amountPaise, gstPaise: d.gstPaise, interestPaise: d.interestPaise };
    gstPaise = allocatePayment(i.amountPaise, due).gstPaise;
  }
  const cleared = i.mode !== 'cheque';
  const [p] = await tx
    .insert(payments)
    .values({
      organisationId: orgId,
      createdBy: userId,
      contactId: contact[0]?.contact_id ?? null,
      bookingId: i.bookingId,
      demandId: i.demandId,
      amountPaise: i.amountPaise,
      gstPaise,
      mode: i.mode,
      reference: i.reference,
      bankAccountId: i.bankAccountId,
      status: cleared ? 'cleared' : 'pending',
      receivedAt: new Date(`${i.receivedOn}T12:00:00+05:30`),
    })
    .returning();
  let receiptCode: string | null = null;
  if (cleared) receiptCode = await afterClearedTx(tx, orgId, p!.id);
  return { payment: p!, receiptCode };
}

export async function afterClearedTx(tx: Tx, orgId: string, paymentId: string): Promise<string> {
  const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId));
  const [existing] = await tx.select({ code: receipts.code }).from(receipts).where(eq(receipts.paymentId, paymentId));
  const code = existing?.code ?? (await nextCode(tx, 'RC'));
  if (!existing) await tx.insert(receipts).values({ organisationId: orgId, code, paymentId });
  if (p?.demandId) await refreshDemandStatusTx(tx, p.demandId);
  else if (p?.bookingId) await applyUnallocatedTx(tx, p.bookingId);
  return code;
}

export async function setPaymentStatusTx(tx: Tx, orgId: string, paymentId: string, status: 'cleared' | 'bounced') {
  const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update');
  if (!p) throw new ActionError('Payment not found');
  if (p.status !== 'pending') throw new ActionError('Only pending payments can be cleared or marked bounced');
  await tx.update(payments).set({ status, updatedAt: new Date() }).where(eq(payments.id, paymentId));
  if (status === 'cleared') return afterClearedTx(tx, orgId, paymentId);
  return null;
}

/** Daily: raise newly triggered demands, mark overdue ones and store their interest. */
export async function dailyFinanceTx(tx: Tx, orgId: string, today = istToday()) {
  const bs = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.status, 'confirmed'), isNull(bookings.deletedAt)));
  let raised = 0;
  for (const b of bs) raised += await raiseDueDemandsTx(tx, orgId, b.id, today);
  const open = await tx.select({ id: demands.id, bookingId: demands.bookingId }).from(demands).where(and(inArray(demands.status, ['raised', 'sent', 'partially_paid', 'overdue']), sql`${demands.dueDate} < ${today}`, isNull(demands.deletedAt)));
  for (const d of open) {
    const lite = (await demandsFor(tx, d.bookingId, today)).find((x) => x.id === d.id);
    if (lite) await tx.update(demands).set({ interestPaise: lite.interestPaise, status: lite.paidPaise > 0 ? 'partially_paid' : 'overdue', updatedAt: new Date() }).where(eq(demands.id, d.id));
  }
  return { raised, overdue: open.length };
}

export async function kycForBooking(tx: Tx, bookingId: string) {
  return tx
    .select({ id: kycDocuments.id, contactId: kycDocuments.contactId, kind: kycDocuments.kind, numberMasked: kycDocuments.numberMasked, status: kycDocuments.status, mediaId: kycDocuments.mediaId })
    .from(kycDocuments)
    .where(and(eq(kycDocuments.bookingId, bookingId), isNull(kycDocuments.deletedAt)))
    .orderBy(asc(kycDocuments.createdAt));
}
