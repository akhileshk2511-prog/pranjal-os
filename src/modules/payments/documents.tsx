// Loads data for each finance document and renders it to PDF bytes.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { media } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { formatDate } from '@/lib/format';
import { CostSheetDoc, DemandLetter, Receipt, renderPdf, rs, type OrgHead } from './pdf';
import { billToOf } from '@/modules/commissions/engine';
import { InvoiceDoc } from './invoice-pdf';

const one = async <T,>(tx: Tx, q: ReturnType<typeof sql>): Promise<T | undefined> => ((await tx.execute(q)) as unknown as T[])[0];

export async function orgHead(tx: Tx, orgId: string): Promise<OrgHead> {
  const o = await one<OrgHead>(tx, sql`select name, legal_name as "legalName", gstin, rera_number as "reraNumber" from organisations where id = ${orgId}`);
  return o ?? { name: 'Pranjal Properties', legalName: null, gstin: null, reraNumber: null };
}

type BookingHead = { code: string; project: string; unit: string; customer: string; email: string | null; phone: string | null; cost_sheet_id: string | null };
const bookingHead = (tx: Tx, bookingId: string) =>
  one<BookingHead>(tx, sql`
    select b.code, p.name as project, t.name || ' ' || u.unit_number as unit, b.cost_sheet_id,
      coalesce((select string_agg(c.full_name, ' and ' order by a.is_primary desc) from booking_applicants a join contacts c on c.id = a.contact_id where a.booking_id = b.id and a.deleted_at is null), '') as customer,
      (select c.primary_email from booking_applicants a join contacts c on c.id = a.contact_id where a.booking_id = b.id and a.is_primary limit 1) as email,
      (select coalesce(c.whatsapp_phone, c.primary_phone) from booking_applicants a join contacts c on c.id = a.contact_id where a.booking_id = b.id and a.is_primary limit 1) as phone
    from bookings b join units u on u.id = b.unit_id join towers t on t.id = u.tower_id join projects p on p.id = b.project_id
    where b.id = ${bookingId}`);

type Line = { key: string; label: string; amountPaise: number; gstPaise: number; bankAccountId?: string };

async function costSheetData(tx: Tx, orgId: string, costSheetId: string, title: string, customer: string | null) {
  const cs = await one<{ lines: Line[]; total_paise: string; valid_until: string | null; created_at: string }>(tx, sql`select lines, total_paise, valid_until, created_at from cost_sheets where id = ${costSheetId}`);
  if (!cs) return null;
  const banks = (await tx.execute(sql`select id, label, bank_name, account_number_masked from bank_accounts where deleted_at is null`)) as unknown as { id: string; label: string; bank_name: string; account_number_masked: string }[];
  const name = new Map(banks.map((b) => [b.id, `${b.label}, ${b.bank_name} ${b.account_number_masked}`]));
  const split = new Map<string, number>();
  for (const l of cs.lines) {
    const k = l.bankAccountId ? (name.get(l.bankAccountId) ?? 'Account') : 'To be advised';
    split.set(k, (split.get(k) ?? 0) + l.amountPaise + l.gstPaise);
  }
  return {
    org: await orgHead(tx, orgId),
    title,
    date: formatDate(cs.created_at),
    customer,
    lines: cs.lines.map((l) => ({ label: l.label, amountPaise: l.amountPaise, gstPaise: l.gstPaise })),
    totalPaise: Number(cs.total_paise),
    validUntil: cs.valid_until ? formatDate(cs.valid_until) : null,
    bankSplit: [...split.entries()].map(([label, amountPaise]) => ({ label, amountPaise })),
  };
}

export async function bookingFormPdf(tx: Tx, orgId: string, bookingId: string) {
  const h = await bookingHead(tx, bookingId);
  if (!h?.cost_sheet_id) throw new Error('Booking has no cost sheet');
  const d = await costSheetData(tx, orgId, h.cost_sheet_id, `${h.project}, unit ${h.unit}, booking ${h.code}`, h.customer);
  const pdf = await renderPdf(<CostSheetDoc d={d!} heading="Booking form" />);
  return { pdf, code: h.code, signers: [{ name: h.customer, email: h.email, phone: h.phone }] };
}

export async function costSheetPdf(tx: Tx, orgId: string, costSheetId: string) {
  const r = await one<{ project: string; unit: string; customer: string | null }>(tx, sql`
    select p.name as project, t.name || ' ' || u.unit_number as unit, c.full_name as customer
    from cost_sheets cs join units u on u.id = cs.unit_id join towers t on t.id = u.tower_id join projects p on p.id = u.project_id
    left join leads l on l.id = cs.lead_id left join contacts c on c.id = l.contact_id where cs.id = ${costSheetId}`);
  if (!r) return null;
  const d = await costSheetData(tx, orgId, costSheetId, `${r.project}, unit ${r.unit}`, r.customer);
  return d ? renderPdf(<CostSheetDoc d={d} />) : null;
}

export async function demandPdf(tx: Tx, orgId: string, demandId: string, interestPaise?: number) {
  const r = await one<{ code: string; booking_id: string; stage: string | null; amount_paise: string; gst_paise: string; interest_paise: string; due_date: string; created_at: string; bank: DemandBank | null }>(tx, sql`
    select d.code, d.booking_id, s.name as stage, d.amount_paise, d.gst_paise, d.interest_paise, d.due_date::text, d.created_at,
      (select json_build_object('label', ba.label, 'bankName', ba.bank_name, 'accountName', ba.account_name, 'accountNumberMasked', ba.account_number_masked, 'ifsc', ba.ifsc) from bank_accounts ba where ba.id = d.bank_account_id) as bank
    from demands d left join payment_plan_stages s on s.id = d.plan_stage_id where d.id = ${demandId}`);
  if (!r) return null;
  const h = (await bookingHead(tx, r.booking_id))!;
  return {
    code: r.code,
    head: h,
    pdf: await renderPdf(
      <DemandLetter
        d={{
          org: await orgHead(tx, orgId),
          code: r.code,
          date: formatDate(r.created_at),
          customer: h.customer,
          project: h.project,
          unit: h.unit,
          bookingCode: h.code,
          stage: r.stage ?? 'Instalment',
          amountPaise: Number(r.amount_paise),
          gstPaise: Number(r.gst_paise),
          interestPaise: interestPaise ?? Number(r.interest_paise),
          dueDate: formatDate(r.due_date),
          bank: r.bank,
        }}
      />,
    ),
  };
}
type DemandBank = { label: string; bankName: string; accountName: string; accountNumberMasked: string; ifsc: string };

export async function receiptPdf(tx: Tx, orgId: string, paymentId: string) {
  const r = await one<{ code: string; issued_at: string; amount_paise: string; gst_paise: string; mode: string; reference: string | null; booking_id: string | null; demand_code: string | null; interest: string | null }>(tx, sql`
    select rc.code, rc.issued_at, p.amount_paise, p.gst_paise, p.mode, p.reference, p.booking_id, d.code as demand_code, d.interest_paise as interest
    from receipts rc join payments p on p.id = rc.payment_id left join demands d on d.id = p.demand_id where rc.payment_id = ${paymentId}`);
  if (!r) return null;
  const h = r.booking_id ? await bookingHead(tx, r.booking_id) : undefined;
  const amount = Number(r.amount_paise);
  const gst = Number(r.gst_paise);
  const interest = Math.min(Number(r.interest ?? 0), amount - gst);
  return renderPdf(
    <Receipt
      d={{
        org: await orgHead(tx, orgId),
        code: r.code,
        date: formatDate(r.issued_at),
        customer: h?.customer ?? 'Customer',
        against: h ? `Booking ${h.code}, ${h.project} unit ${h.unit}${r.demand_code ? `, demand ${r.demand_code}` : ', booking amount'}` : 'Payment',
        mode: r.mode,
        reference: r.reference,
        basePaise: amount - gst - Math.max(0, interest),
        gstPaise: gst,
        interestPaise: Math.max(0, interest),
        amountPaise: amount,
      }}
    />,
  );
}

export async function invoicePdf(tx: Tx, orgId: string, invoiceId: string) {
  const r = await one<{ code: string; issue_date: string; due_date: string | null; place_of_supply: string; gstin: string | null; sac_code: string; lines: { label: string; amountPaise: number }[]; subtotal_paise: string; cgst_paise: string; sgst_paise: string; igst_paise: string; tds_paise: string; total_paise: string; bill_to: string | null }>(tx, sql`
    select i.code, i.issue_date::text, i.due_date::text, i.place_of_supply, i.gstin, i.sac_code, i.lines, i.subtotal_paise, i.cgst_paise, i.sgst_paise, i.igst_paise, i.tds_paise, i.total_paise,
      coalesce(c.full_name, pa.firm_name) as bill_to
    from invoices i left join contacts c on c.id = i.bill_to_contact_id left join partners pa on pa.id = i.bill_to_partner_id where i.id = ${invoiceId}`);
  if (!r) return null;
  return renderPdf(
    <InvoiceDoc
      d={{
        org: await orgHead(tx, orgId),
        code: r.code,
        issueDate: formatDate(r.issue_date),
        dueDate: r.due_date ? formatDate(r.due_date) : null,
        billTo: r.bill_to ?? billToOf(r.lines).billTo,
        gstin: r.gstin,
        placeOfSupply: r.place_of_supply,
        sac: r.sac_code,
        lines: billToOf(r.lines).lines,
        subtotalPaise: Number(r.subtotal_paise),
        cgstPaise: Number(r.cgst_paise),
        sgstPaise: Number(r.sgst_paise),
        igstPaise: Number(r.igst_paise),
        tdsPaise: Number(r.tds_paise),
        totalPaise: Number(r.total_paise),
      }}
    />,
  );
}

/** Stores a PDF privately and records it as media. Returns the media id and a 7 day signed link. */
export async function storePdf(tx: Tx, orgId: string, userId: string | null, folder: string, name: string, pdf: Buffer) {
  const key = `finance/${orgId}/${folder}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]+/g, '_')}.pdf`;
  await storage().put('private-docs', key, pdf, { contentType: 'application/pdf' });
  const [m] = await tx
    .insert(media)
    .values({ organisationId: orgId, createdBy: userId, kind: 'document', bucket: 'private-docs', storageKey: key, originalName: `${name}.pdf`, mime: 'application/pdf', sizeBytes: pdf.length, tags: ['finance', folder] })
    .returning({ id: media.id });
  return { mediaId: m!.id, url: storage().url('private-docs', key, { expiresInSeconds: 7 * 86_400 }) };
}

export { rs };
