// Booking state machine and approval chain (F10.6). Pure.
// draft -> kyc_pending -> pending_approval -> approved -> confirmed; cancelled from any open state.
// Approval chain depends on the discount: up to 1% the sales manager signs off; above 1% the sales manager and
// then a director; above 3% a director only (the manager cannot sanction it, so the step is skipped).

export type BookingStatus = 'draft' | 'kyc_pending' | 'pending_approval' | 'approved' | 'confirmed' | 'cancelled';
export type ApproverRole = 'sales_manager' | 'director';

export const STATUS_LABEL: Record<BookingStatus, string> = {
  draft: 'Draft',
  kyc_pending: 'KYC pending',
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
};

export const STEPS: BookingStatus[] = ['draft', 'kyc_pending', 'pending_approval', 'approved', 'confirmed'];

export function approvalChain(discountPaise: number, agreementValuePaise: number): ApproverRole[] {
  const gross = agreementValuePaise + discountPaise;
  const pct = gross > 0 ? (discountPaise / gross) * 100 : 0;
  if (pct > 3) return ['director'];
  if (pct > 1) return ['sales_manager', 'director'];
  return ['sales_manager'];
}

/** Roles that may act on a step. Directors and super admins can sign any step. */
export function canSign(roleKey: string, step: ApproverRole): boolean {
  return roleKey === step || roleKey === 'director' || roleKey === 'super_admin';
}

export const REQUIRED_KYC = ['pan', 'address'] as const;
const ADDRESS_DOCS = new Set(['aadhaar', 'address_proof', 'electricity_bill']);

/** Missing KYC per applicant: every applicant needs a PAN and one address document. */
export function kycGaps(applicants: { contactId: string; name: string; docs: string[] }[]): { contactId: string; name: string; missing: string[] }[] {
  return applicants
    .map((a) => {
      const missing: string[] = [];
      if (!a.docs.includes('pan')) missing.push('PAN');
      if (!a.docs.some((d) => ADDRESS_DOCS.has(d))) missing.push('Aadhaar or address proof');
      return { contactId: a.contactId, name: a.name, missing };
    })
    .filter((g) => g.missing.length > 0);
}

/** Booking can be confirmed once approved, the agreement is signed and the booking amount has cleared. */
export function confirmBlockers(b: { status: BookingStatus; esignStatus: string; bookingAmountPaise: number | null; clearedPaise: number }): string[] {
  const out: string[] = [];
  if (b.status !== 'approved') out.push('Booking is not approved yet');
  if (b.esignStatus !== 'signed') out.push('Booking form is not signed yet');
  if ((b.bookingAmountPaise ?? 0) > b.clearedPaise) out.push('Booking amount has not cleared yet');
  return out;
}

export function maskDocNumber(kind: string, raw: string): string {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (kind === 'aadhaar') return `XXXX XXXX ${s.slice(-4)}`;
  if (kind === 'pan') return `${'X'.repeat(Math.max(0, s.length - 4))}${s.slice(-4)}`;
  return s.length > 4 ? `${'X'.repeat(s.length - 4)}${s.slice(-4)}` : 'XXXX';
}

export function validDocNumber(kind: string, raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (kind === 'pan') return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(s);
  if (kind === 'aadhaar') return /^[2-9][0-9]{11}$/.test(s);
  return s.length >= 4;
}
