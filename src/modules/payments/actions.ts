'use server';
// Demands and payments (F10.5, F10.7): raise and send demand letters, record payments, clear cheques, receipts.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { bookings, demands } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { formatDate, formatINR } from '@/lib/format';
import { demandsFor, raiseDueDemandsTx, recordPaymentTx, setPaymentStatusTx } from '@/modules/bookings/service';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { demandPdf, storePdf } from './documents';

export const raiseDemands = action(
  { module: 'payments', perm: 'create', input: z.object({ bookingId: z.uuid() }), audit: { action: 'create', entityType: 'demands' } },
  async ({ tx, session, input, setAudit }) => {
    const n = await raiseDueDemandsTx(tx, session.orgId, input.bookingId);
    setAudit({ entityId: input.bookingId, summary: `${n} demand(s) raised` });
    return { raised: n };
  },
);

/**
 * Renders the demand letter, stores it privately and sends a 7 day link to the primary applicant on each channel.
 * Service message: allowed for a customer with a booking unless they opted out or are marked do not contact.
 */
export const sendDemand = action(
  {
    module: 'payments',
    perm: 'create',
    input: z.object({ id: z.uuid(), channels: z.array(z.enum(['whatsapp', 'email'])).min(1).max(2) }),
    audit: { action: 'send', entityType: 'demands' },
  },
  async ({ tx, session, input, setAudit }) => {
    const [d] = await tx.select().from(demands).where(and(eq(demands.id, input.id), isNull(demands.deletedAt)));
    if (!d || d.status === 'cancelled' || d.status === 'paid') throw new ActionError('This demand cannot be sent');
    const live = (await demandsFor(tx, d.bookingId)).find((x) => x.id === d.id);
    const doc = await demandPdf(tx, session.orgId, d.id, live?.interestPaise);
    if (!doc) throw new ActionError('Demand not found');
    const stored = await storePdf(tx, session.orgId, session.userId, 'demands', doc.code, doc.pdf);
    const [primary] = (await tx.execute<{ contact_id: string; lead_id: string | null }>(sql`
      select a.contact_id, b.lead_id from booking_applicants a join bookings b on b.id = a.booking_id
      where a.booking_id = ${d.bookingId} and a.is_primary limit 1`)) as unknown as { contact_id: string; lead_id: string | null }[];
    if (!primary) throw new ActionError('Booking has no primary applicant');
    const total = (live?.amountPaise ?? d.amountPaise) + (live?.gstPaise ?? d.gstPaise) + (live?.interestPaise ?? 0);
    const text = `Demand ${doc.code} for ${doc.head.project} unit ${doc.head.unit}: ${formatINR(total)} due by ${formatDate(d.dueDate)}. Letter: ${stored.url}`;
    const sent: string[] = [];
    const skipped: string[] = [];
    for (const ch of input.channels) {
      const facts = (await loadFacts(tx, ch, [primary.contact_id])).get(primary.contact_id);
      const ok = eligibilityOf(ch, 'service', facts);
      if (!ok.ok || !facts?.address) {
        skipped.push(`${ch}: ${ok.ok ? 'no address' : ok.reason}`);
        continue;
      }
      const r = await sendOutbound(tx, {
        orgId: session.orgId,
        actorUserId: session.userId,
        channel: ch,
        contactId: primary.contact_id,
        leadId: primary.lead_id,
        address: facts.address,
        body: text,
        ...(ch === 'email'
          ? { subject: `Demand ${doc.code}: ${doc.head.project} unit ${doc.head.unit}`, html: `<p>Dear ${facts.firstName ?? facts.fullName},</p><p>${text.replace(stored.url, `<a href="${stored.url}">Download the demand letter (PDF)</a>`)}</p>` }
          : { templateName: 'demand_letter' }),
      });
      if (r.status !== 'failed') sent.push(ch);
      else skipped.push(`${ch}: ${r.error ?? 'failed'}`);
    }
    if (!sent.length) throw new ActionError(`Not sent. ${skipped.join('; ')}`);
    await tx
      .update(demands)
      .set({ pdfMediaId: stored.mediaId, sentAt: new Date(), sentChannels: sql`array(select distinct unnest(${demands.sentChannels} || ${`{${sent.join(',')}}`}::text[]))`, status: d.status === 'raised' || d.status === 'draft' ? 'sent' : d.status, interestPaise: live?.interestPaise ?? d.interestPaise, updatedAt: new Date() })
      .where(eq(demands.id, d.id));
    setAudit({ entityId: d.id, summary: `Demand ${doc.code} sent on ${sent.join(' and ')}` });
    return { id: d.id, sent, skipped };
  },
);

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const recordPayment = action(
  {
    module: 'payments',
    perm: 'create',
    input: z.object({
      bookingId: z.uuid(),
      demandId: z.uuid().nullable().default(null),
      amountPaise: z.number().int().min(100).max(1_000_000_000_000),
      mode: z.enum(['upi', 'neft', 'rtgs', 'imps', 'cheque', 'cash', 'card']),
      reference: z.string().trim().max(80).nullable().default(null),
      receivedOn: ymd,
      bankAccountId: z.uuid().nullable().default(null),
    }),
    audit: { action: 'create', entityType: 'payments' },
  },
  async ({ tx, session, input, setAudit }) => {
    if (input.mode === 'cash' && input.amountPaise >= 2_00_000_00) throw new ActionError('Cash of ₹2 lakh or more cannot be accepted (Income Tax Act section 269ST)');
    const [b] = await tx.select({ code: bookings.code }).from(bookings).where(eq(bookings.id, input.bookingId));
    const r = await recordPaymentTx(tx, session.orgId, session.userId, input);
    setAudit({ entityId: r.payment.id, summary: `${formatINR(input.amountPaise)} by ${input.mode.toUpperCase()} on ${b?.code ?? 'booking'}${r.receiptCode ? `, receipt ${r.receiptCode}` : ', waiting to clear'}` });
    return { id: r.payment.id, receiptCode: r.receiptCode, status: r.payment.status };
  },
);

export const setPaymentStatus = action(
  { module: 'payments', perm: 'edit', input: z.object({ id: z.uuid(), status: z.enum(['cleared', 'bounced']) }), audit: { action: 'update', entityType: 'payments' } },
  async ({ tx, session, input, setAudit }) => {
    const code = await setPaymentStatusTx(tx, session.orgId, input.id, input.status);
    setAudit({ entityId: input.id, summary: input.status === 'cleared' ? `Cleared, receipt ${code}` : 'Bounced' });
    return { id: input.id, receiptCode: code };
  },
);
