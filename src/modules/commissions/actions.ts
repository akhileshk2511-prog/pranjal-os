'use server';
// Commission moves, partner and agent payouts, and brokerage invoices (F10.8).
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { commissionRules, commissions, invoices, payouts } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { formatINR } from '@/lib/format';
import { nextInvoiceCode } from '@/modules/bookings/codes';
import { istToday } from '@/modules/bookings/service';
import { gstSplit } from '@/modules/payments/money';
import { BILL_TO, canMove, STATUS_LABEL, type CommissionStatus } from './engine';

/** Agent and partner rows: Due to Paid (records a payout net of TDS), Paid to Settled. Firm rows move through invoices. */
export const moveCommission = action(
  { module: 'commissions', perm: 'edit', input: z.object({ id: z.uuid(), to: z.enum(['due', 'paid', 'settled', 'cancelled']) }), audit: { action: 'update', entityType: 'commissions' } },
  async ({ tx, session, input, setAudit }) => {
    const [c] = await tx.select().from(commissions).where(and(eq(commissions.id, input.id), isNull(commissions.deletedAt))).for('update');
    if (!c) throw new ActionError('Commission not found');
    if (c.beneficiary === 'firm' && (input.to === 'paid' || input.to === 'due')) throw new ActionError('Firm brokerage moves when its invoice is issued and paid');
    if (!canMove(c.status as CommissionStatus, input.to)) throw new ActionError(`Cannot move from ${STATUS_LABEL[c.status as CommissionStatus]} to ${STATUS_LABEL[input.to]}`);
    const now = new Date();
    let payoutId = c.payoutId;
    if (input.to === 'paid' && c.beneficiary !== 'firm') {
      const [p] = await tx
        .insert(payouts)
        .values({ organisationId: session.orgId, createdBy: session.userId, partnerId: c.partnerId, userId: c.userId, amountPaise: c.amountPaise - c.tdsPaise, tdsPaise: c.tdsPaise, status: 'paid', paidAt: now })
        .returning({ id: payouts.id });
      payoutId = p!.id;
    }
    await tx.update(commissions).set({ status: input.to, payoutId, updatedAt: now, updatedBy: session.userId }).where(eq(commissions.id, c.id));
    setAudit({ summary: `${formatINR(c.amountPaise)} commission ${STATUS_LABEL[c.status as CommissionStatus]} to ${STATUS_LABEL[input.to]}` });
    return { id: c.id, status: input.to };
  },
);

/** One GST invoice for due firm brokerage rows. Place of supply decides CGST and SGST or IGST. */
export const createInvoice = action(
  {
    module: 'invoices',
    perm: 'create',
    input: z.object({
      commissionIds: z.array(z.uuid()).min(1).max(50),
      billToName: z.string().trim().min(2).max(160),
      gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN looks wrong').nullable().default(null),
      placeOfSupply: z.string().trim().min(2).max(40).default('27-Maharashtra'),
      dueInDays: z.number().int().min(0).max(120).default(15),
    }),
    audit: { action: 'create', entityType: 'invoices' },
  },
  async ({ tx, session, input, setAudit }) => {
    const rows = (await tx.execute<{ id: string; amount_paise: string; status: string; beneficiary: string; label: string }>(sql`
      select commissions.id, commissions.amount_paise, commissions.status, commissions.beneficiary,
        coalesce('Brokerage on booking ' || b.code || ', ' || p.name || ' unit ' || t.name || ' ' || u.unit_number, 'Brokerage') as label
      from commissions left join bookings b on b.id = commissions.booking_id left join projects p on p.id = b.project_id
      left join units u on u.id = b.unit_id left join towers t on t.id = u.tower_id
      where ${inArray(commissions.id, input.commissionIds)} and commissions.deleted_at is null for update of commissions`)) as unknown as { id: string; amount_paise: string; status: string; beneficiary: string; label: string }[];
    if (rows.length !== input.commissionIds.length) throw new ActionError('Some commissions were not found');
    if (rows.some((r) => r.beneficiary !== 'firm' || r.status !== 'due')) throw new ActionError('Only due firm brokerage can be invoiced');
    const issueDate = istToday();
    const code = await nextInvoiceCode(tx, issueDate);
    // invoices has no bill-to name column for parties outside contacts and partners (developers), so the first
    // line carries it with a zero amount; billToOf() reads it back.
    const lines = [{ label: `${BILL_TO}${input.billToName}`, amountPaise: 0 }, ...rows.map((r) => ({ label: r.label, amountPaise: Number(r.amount_paise) }))];
    const subtotal = rows.reduce((s, r) => s + Number(r.amount_paise), 0);
    const g = gstSplit(subtotal, input.placeOfSupply);
    const tds = Math.round((subtotal * 2) / 100 / 100) * 100; // 194H, deducted by the payer on the taxable value
    const due = new Date(Date.parse(`${issueDate}T00:00:00Z`) + input.dueInDays * 86_400_000).toISOString().slice(0, 10);
    const [inv] = await tx
      .insert(invoices)
      .values({
        organisationId: session.orgId,
        createdBy: session.userId,
        code,
        kind: 'brokerage',
        issueDate,
        dueDate: due,
        placeOfSupply: input.placeOfSupply,
        gstin: input.gstin,
        lines,
        subtotalPaise: subtotal,
        ...g,
        tdsPaise: tds,
        totalPaise: subtotal + g.cgstPaise + g.sgstPaise + g.igstPaise,
        status: 'issued',
      })
      .returning({ id: invoices.id, code: invoices.code });
    await tx.update(commissions).set({ status: 'invoiced', invoiceId: inv!.id, gstPaise: sql`round(${commissions.amountPaise} * 0.18)`, updatedAt: new Date() }).where(inArray(commissions.id, input.commissionIds));
    setAudit({ entityId: inv!.id, summary: `Invoice ${code} for ${formatINR(subtotal)} plus GST to ${input.billToName}` });
    return inv!;
  },
);

/** Invoice paid: its commissions become Paid. Void: they go back to Due. */
export const setInvoiceStatus = action(
  { module: 'invoices', perm: 'edit', input: z.object({ id: z.uuid(), status: z.enum(['paid', 'void']) }), audit: { action: 'update', entityType: 'invoices' } },
  async ({ tx, input, setAudit }) => {
    const [inv] = await tx.select().from(invoices).where(eq(invoices.id, input.id)).for('update');
    if (!inv) throw new ActionError('Invoice not found');
    if (inv.status === 'void' || inv.status === 'paid') throw new ActionError(`Invoice is already ${inv.status}`);
    const now = new Date();
    await tx.update(invoices).set({ status: input.status, updatedAt: now }).where(eq(invoices.id, inv.id));
    if (input.status === 'paid') await tx.update(commissions).set({ status: 'paid', updatedAt: now }).where(and(eq(commissions.invoiceId, inv.id), eq(commissions.status, 'invoiced')));
    else await tx.update(commissions).set({ status: 'due', invoiceId: null, gstPaise: 0, updatedAt: now }).where(and(eq(commissions.invoiceId, inv.id), eq(commissions.status, 'invoiced')));
    setAudit({ summary: `Invoice ${inv.code} marked ${input.status}` });
    return { id: inv.id, status: input.status };
  },
);

const ruleZ = z.object({
  id: z.uuid().nullable().default(null),
  name: z.string().trim().min(2).max(120),
  dealType: z.enum(['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale']).nullable(),
  projectId: z.uuid().nullable().default(null),
  beneficiary: z.enum(['firm', 'agent', 'co_broker', 'channel_partner']),
  basis: z.enum(['percent_of_value', 'months_of_rent', 'fixed']),
  percent: z.number().min(0).max(100).nullable().default(null),
  months: z.number().min(0).max(24).nullable().default(null),
  fixedPaise: z.number().int().min(0).nullable().default(null),
  priority: z.number().int().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
});

export const saveCommissionRule = action(
  { module: 'commissions', perm: 'edit', input: ruleZ, audit: { action: 'update', entityType: 'commission_rules' } },
  async ({ tx, session, input }) => {
    const { id, ...v } = input;
    if (id) {
      const [r] = await tx.update(commissionRules).set({ ...v, updatedAt: new Date(), updatedBy: session.userId }).where(eq(commissionRules.id, id)).returning({ id: commissionRules.id });
      if (!r) throw new ActionError('Rule not found');
      return r;
    }
    const [r] = await tx.insert(commissionRules).values({ ...v, organisationId: session.orgId, createdBy: session.userId }).returning({ id: commissionRules.id });
    return r!;
  },
);
