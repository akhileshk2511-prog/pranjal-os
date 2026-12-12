'use server';
// Booking engine actions (F10.6): quote, create, KYC, approval chain, e-sign, confirm, cancel.
import { createHmac } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { after } from 'next/server';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { bookings, kycDocuments, media } from '@/db/schema';
import { esignAdapter, mockEsign } from '@/integrations/esign';
import { storage } from '@/integrations/storage';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { loadUnit, quote } from '@/modules/cost-sheets/quote';
import type { CostSheet } from '@/modules/cost-sheets/engine';
import { publishUnitChanges } from '@/modules/inventory';
import { bookingFormPdf } from '@/modules/payments/documents';
import { validDocNumber, maskDocNumber } from './flow';
import {
  cancelBookingTx, confirmBookingTx, createBookingTx, decideApprovalTx, submitForApprovalTx,
} from './service';

const buyerZ = z.enum(['man', 'woman', 'women_jointly', 'joint_with_man']);
const paiseZ = z.number().int().min(0).max(1_000_000_000_000);

export async function quoteUnit(input: { unitId: string; discountPaise?: number; buyer?: z.infer<typeof buyerZ> }): Promise<ActionResult<{ sheet: CostSheet; unitLabel: string; banks: Record<string, string> } | null>> {
  const s = await requireSession();
  if (!can(s, 'bookings', 'view')) return { ok: false, error: 'Not allowed' };
  const p = z.object({ unitId: z.uuid(), discountPaise: paiseZ.optional(), buyer: buyerZ.optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: 'Pick a unit' };
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const u = await loadUnit(tx, p.data.unitId);
    if (!u) return { ok: false as const, error: 'Unit not found' };
    const sheet = quote(u, { ...(p.data.discountPaise !== undefined ? { discountPaise: p.data.discountPaise } : {}), ...(p.data.buyer ? { buyer: p.data.buyer } : {}) });
    if (!sheet) return { ok: true as const, data: null };
    return { ok: true as const, data: { sheet, unitLabel: `${u.projectName}, ${u.towerName} ${u.unitNumber}`, banks: Object.fromEntries(u.banks.map((b) => [b.id, `${b.label} (${b.bankName} ${b.accountNumberMasked})`])) } };
  });
}

export const createBooking = action(
  {
    module: 'bookings',
    perm: 'create',
    input: z.object({
      unitId: z.uuid(),
      leadId: z.uuid().nullable(),
      primaryContactId: z.uuid(),
      coApplicantIds: z.array(z.uuid()).max(3).default([]),
      channelPartnerId: z.uuid().nullable().default(null),
      paymentPlanId: z.uuid(),
      discountPaise: paiseZ.default(0),
      bookingAmountPaise: paiseZ.min(100),
      buyer: buyerZ.default('man'),
    }),
    audit: { action: 'create', entityType: 'bookings' },
  },
  async ({ tx, session, input, setAudit }) => {
    const r = await createBookingTx(tx, session.orgId, session.userId, input);
    setAudit({ summary: `Booking ${r.booking.code} for ${r.unit.towerName} ${r.unit.unitNumber}, ${r.unit.projectName}` });
    return { id: r.booking.id, code: r.booking.code };
  },
);

const KYC_KINDS = ['pan', 'aadhaar', 'address_proof', 'photo', 'electricity_bill'] as const;
const hashNumber = (n: string) => createHmac('sha256', process.env.AUTH_SECRET ?? 'dev').update(n.replace(/\s+/g, '').toUpperCase()).digest('hex');

/** KYC upload: stored privately, number kept only masked plus a keyed hash for duplicate checks. Max 8 MB. */
export async function uploadKyc(form: FormData): Promise<ActionResult<{ id: string; numberMasked: string | null }>> {
  const s = await requireSession();
  if (!can(s, 'bookings', 'edit') && !can(s, 'bookings', 'create')) return { ok: false, error: 'Not allowed' };
  const p = z
    .object({ bookingId: z.uuid(), contactId: z.uuid(), kind: z.enum(KYC_KINDS), number: z.string().max(40).optional().default('') })
    .safeParse({ bookingId: form.get('bookingId'), contactId: form.get('contactId'), kind: form.get('kind'), number: form.get('number') ?? '' });
  if (!p.success) return { ok: false, error: 'Pick the applicant and document type' };
  const f = form.get('file');
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: 'Pick a file' };
  if (f.size > 8 * 1024 * 1024) return { ok: false, error: 'Files up to 8 MB' };
  const mime = f.type || 'application/octet-stream';
  if (!/^(image\/(jpeg|png|webp|heic)|application\/pdf)$/.test(mime)) return { ok: false, error: 'Upload a photo or a PDF' };
  const num = p.data.number.trim();
  if ((p.data.kind === 'pan' || p.data.kind === 'aadhaar') && !validDocNumber(p.data.kind, num)) {
    return { ok: false, error: p.data.kind === 'pan' ? 'PAN looks wrong (format ABCDE1234F)' : 'Aadhaar should be 12 digits' };
  }
  const safe = f.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
  const key = `kyc/${s.orgId}/${p.data.bookingId}/${crypto.randomUUID()}-${safe}`;
  const body = Buffer.from(await f.arrayBuffer());
  await storage().put('private-docs', key, body, { contentType: mime });
  try {
    return await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
      const [ok] = await tx.execute(sql`select 1 from booking_applicants where booking_id = ${p.data.bookingId} and contact_id = ${p.data.contactId} and deleted_at is null`);
      if (!ok) throw new ActionError('That person is not an applicant on this booking');
      const [m] = await tx
        .insert(media)
        .values({ organisationId: s.orgId, createdBy: s.userId, kind: mime === 'application/pdf' ? 'document' : 'image', bucket: 'private-docs', storageKey: key, originalName: f.name, mime, sizeBytes: f.size, tags: ['kyc'] })
        .returning({ id: media.id });
      const masked = num ? maskDocNumber(p.data.kind, num) : null;
      const [d] = await tx
        .insert(kycDocuments)
        .values({ organisationId: s.orgId, createdBy: s.userId, contactId: p.data.contactId, bookingId: p.data.bookingId, kind: p.data.kind, numberMasked: masked, numberHash: num ? hashNumber(num) : null, mediaId: m!.id })
        .returning({ id: kycDocuments.id });
      return { ok: true as const, data: { id: d!.id, numberMasked: masked } };
    });
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message };
    throw e;
  }
}

export const verifyKyc = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid(), status: z.enum(['verified', 'rejected']) }), audit: { action: 'update', entityType: 'kyc_documents' } },
  async ({ tx, input }) => {
    const [d] = await tx
      .update(kycDocuments)
      .set({ status: input.status, verifiedVia: 'manual', verifiedAt: input.status === 'verified' ? new Date() : null, updatedAt: new Date() })
      .where(and(eq(kycDocuments.id, input.id), isNull(kycDocuments.deletedAt)))
      .returning({ id: kycDocuments.id });
    if (!d) throw new ActionError('Document not found');
    return d;
  },
);

export const submitForApproval = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'update', entityType: 'bookings' } },
  async ({ tx, session, input, setAudit }) => {
    const chain = await submitForApprovalTx(tx, session.orgId, session.userId, input.id);
    setAudit({ entityId: input.id, summary: `Sent for approval: ${chain.join(' then ')}` });
    return { id: input.id, chain };
  },
);

/** Approve or reject the open step. The last approval sends the booking form for e-signature. */
export const decideApproval = action(
  {
    module: 'bookings',
    perm: 'view',
    input: z.object({ id: z.uuid(), decision: z.enum(['approve', 'reject']), note: z.string().max(500).nullable().default(null) }),
    audit: { action: 'approve', entityType: 'bookings' },
  },
  async ({ tx, session, input, setAudit }) => {
    const r = await decideApprovalTx(tx, session, input.id, input.decision, input.note);
    setAudit({ entityId: input.id, summary: input.decision === 'approve' ? (r.status === 'approved' ? 'Approved (final step)' : 'Approved a step') : `Rejected${input.note ? `: ${input.note}` : ''}` });
    if (r.status === 'approved') await sendForSignature(tx, session.orgId, input.id);
    return { id: input.id, status: r.status };
  },
);

async function sendForSignature(tx: Parameters<Parameters<typeof withOrg>[1]>[0], orgId: string, bookingId: string) {
  const { pdf, signers, code } = await bookingFormPdf(tx, orgId, bookingId);
  const env = await esignAdapter().send({ orgId, documentName: `Booking form ${code}`, pdf, signers, reference: bookingId });
  await tx.update(bookings).set({ esignStatus: 'sent', esignRef: env.ref, updatedAt: new Date() }).where(eq(bookings.id, bookingId));
}

export const resendForSignature = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'send', entityType: 'bookings' } },
  async ({ tx, session, input }) => {
    const [b] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, input.id));
    if (b?.status !== 'approved') throw new ActionError('Only approved bookings go out for signature');
    await sendForSignature(tx, session.orgId, input.id);
    return { id: input.id };
  },
);

/** Mock e-sign only: stands in for the signer finishing on the provider's page. Refused when a live provider is set. */
export const simulateSignature = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid(), outcome: z.enum(['signed', 'declined']) }), audit: { action: 'update', entityType: 'bookings' } },
  async ({ tx, input, setAudit }) => {
    if (esignAdapter().live) throw new ActionError('A live e-sign provider is set; signatures come from its webhook');
    const [b] = await tx.select({ ref: bookings.esignRef, esign: bookings.esignStatus }).from(bookings).where(eq(bookings.id, input.id));
    if (!b?.ref || b.esign !== 'sent') throw new ActionError('Nothing is out for signature');
    mockEsign().complete(b.ref, input.outcome);
    await tx.update(bookings).set({ esignStatus: input.outcome, updatedAt: new Date() }).where(eq(bookings.id, input.id));
    setAudit({ entityId: input.id, summary: `Booking form ${input.outcome} (mock e-sign)` });
    return { id: input.id };
  },
);

export const confirmBooking = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid() }), audit: { action: 'update', entityType: 'bookings' } },
  async ({ tx, session, input, setAudit }) => {
    const r = await confirmBookingTx(tx, session.orgId, session.userId, input.id);
    setAudit({ entityId: input.id, summary: `Confirmed; unit booked; ${r.raised} demand(s) raised` });
    after(async () => {
      await publishUnitChanges(session.orgId, [r.change]);
      await (await import('@/modules/conversions/jobs')).trackBookingConversion(session.orgId, input.id).catch(() => {}); // M11: offline conversion
    });
    return { id: input.id, raised: r.raised };
  },
);

export const cancelBooking = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid(), reason: z.string().trim().min(3).max(500) }), audit: { action: 'update', entityType: 'bookings' } },
  async ({ tx, session, input, setAudit }) => {
    const change = await cancelBookingTx(tx, session.userId, input.id, input.reason);
    setAudit({ entityId: input.id, summary: `Cancelled: ${input.reason}` });
    if (change) after(() => publishUnitChanges(session.orgId, [change]));
    return { id: input.id };
  },
);

/** Applicant search for the booking form: leads by code, name or phone digits. */
export async function findApplicants(q: string): Promise<{ leadId: string | null; contactId: string; label: string }[]> {
  const s = await requireSession();
  if (!can(s, 'bookings', 'create')) return [];
  const term = q.trim();
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, '');
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute<{ lead_id: string | null; contact_id: string; code: string | null; name: string }>(sql`
      select l.id as lead_id, c.id as contact_id, l.code, c.full_name as name
      from contacts c left join leads l on l.contact_id = c.id and l.deleted_at is null
      where c.deleted_at is null and (c.full_name ilike ${`%${term}%`} or l.code ilike ${`${term}%`}
        ${digits.length >= 4 ? sql`or c.primary_phone like ${`%${digits}%`}` : sql``})
      order by l.created_at desc nulls last limit 8`)) as unknown as { lead_id: string | null; contact_id: string; code: string | null; name: string }[];
    return rows.map((r) => ({ leadId: r.lead_id, contactId: r.contact_id, label: r.code ? `${r.name} (${r.code})` : r.name }));
  });
}
