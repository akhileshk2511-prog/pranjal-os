// Pure deal rules: parties per deal type, default document checklists, offer ladder moves, codes.
// No database access here so the rules are unit tested directly (tests/unit/deals.test.ts).

export type DealType = 'rental' | 'resale' | 'new_project' | 'commercial_lease' | 'commercial_sale';
export type DealStatus = 'open' | 'won' | 'lost' | 'cancelled';
export type OfferBy = 'buyer' | 'seller' | 'tenant' | 'landlord';
export type OfferStatus = 'made' | 'countered' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';

export interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  mediaId?: string;
}

export const DEAL_TYPE_LABEL: Record<DealType, string> = {
  rental: 'Rental',
  resale: 'Resale',
  new_project: 'New project',
  commercial_lease: 'Commercial lease',
  commercial_sale: 'Commercial sale',
};

export const OFFER_BY_LABEL: Record<OfferBy, string> = { buyer: 'Buyer', seller: 'Seller', tenant: 'Tenant', landlord: 'Landlord' };

/** True when the deal value is a monthly rent rather than a sale price. */
export function isRentDeal(t: DealType): boolean {
  return t === 'rental' || t === 'commercial_lease';
}

/** The two sides who make offers on a deal type: [client side, owner side]. */
export function partiesFor(t: DealType): [OfferBy, OfferBy] {
  return isRentDeal(t) ? ['tenant', 'landlord'] : ['buyer', 'seller'];
}

export function counterParty(t: DealType, by: OfferBy): OfferBy {
  const [a, b] = partiesFor(t);
  if (by !== a && by !== b) throw new Error(`${by} does not make offers on a ${DEAL_TYPE_LABEL[t]} deal`);
  return by === a ? b : a;
}

const RESALE_DOCS: [string, string][] = [
  ['buyer_kyc', 'Buyer KYC (PAN and Aadhaar)'],
  ['seller_kyc', 'Seller KYC (PAN and Aadhaar)'],
  ['title_chain', 'Title chain documents'],
  ['share_certificate', 'Share certificate'],
  ['society_noc', 'Society NOC'],
  ['loan_sanction', 'Loan sanction letter'],
  ['token_receipt', 'Token receipt'],
  ['afs_draft', 'Agreement for sale draft'],
  ['stamp_duty', 'Stamp duty paid'],
  ['registration', 'Registration done'],
];
const RENTAL_DOCS: [string, string][] = [
  ['tenant_kyc', 'Tenant KYC (PAN and Aadhaar)'],
  ['landlord_kyc', 'Landlord KYC (PAN and Aadhaar)'],
  ['ownership_proof', 'Ownership proof (index II or share certificate)'],
  ['society_noc', 'Society NOC'],
  ['token_receipt', 'Token receipt'],
  ['ll_draft', 'Leave and licence draft'],
  ['police_verification', 'Police verification'],
  ['registration', 'Leave and licence registered'],
];
const NEW_PROJECT_DOCS: [string, string][] = [
  ['buyer_kyc', 'Buyer KYC (PAN and Aadhaar)'],
  ['eoi_form', 'EOI form'],
  ['cost_sheet', 'Cost sheet shared'],
  ['booking_form', 'Booking form signed'],
  ['booking_receipt', 'Booking amount receipt'],
  ['allotment_letter', 'Allotment letter'],
  ['afs_registered', 'Agreement for sale registered'],
];
const COMMERCIAL_LEASE_DOCS: [string, string][] = [
  ['tenant_kyc', 'Tenant company KYC (PAN, GST, COI)'],
  ['landlord_kyc', 'Landlord KYC'],
  ['ownership_proof', 'Ownership proof'],
  ['term_sheet', 'Term sheet signed'],
  ['token_receipt', 'Token receipt'],
  ['lease_draft', 'Lease deed draft'],
  ['registration', 'Lease deed registered'],
];

export function defaultChecklist(t: DealType): ChecklistItem[] {
  const src = t === 'rental' ? RENTAL_DOCS : t === 'new_project' ? NEW_PROJECT_DOCS : t === 'commercial_lease' ? COMMERCIAL_LEASE_DOCS : RESALE_DOCS;
  return src.map(([key, label]) => ({ key, label, done: false }));
}

export function checklistProgress(items: readonly ChecklistItem[]): { done: number; total: number; pct: number } {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
}

/** Toggle one item (unknown keys are an error so a stale client cannot add rows by accident). */
export function toggleItem(items: readonly ChecklistItem[], key: string, done: boolean): ChecklistItem[] {
  if (!items.some((i) => i.key === key)) throw new Error('Unknown checklist item');
  return items.map((i) => (i.key === key ? { ...i, done } : i));
}

export function addItem(items: readonly ChecklistItem[], label: string): ChecklistItem[] {
  const clean = label.trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Name the document');
  const base = clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'doc';
  let key = `custom_${base}`;
  for (let n = 2; items.some((i) => i.key === key); n++) key = `custom_${base}_${n}`;
  return [...items, { key, label: clean, done: false }];
}

// ---------- offers ----------

export interface OfferLike {
  id: string;
  parentOfferId: string | null;
  madeBy: OfferBy;
  amountPaise: number;
  status: OfferStatus;
  createdAt: Date | string;
}

/** The one offer still waiting for an answer (newest 'made'), if any. */
export function openOffer<T extends OfferLike>(offers: readonly T[]): T | null {
  const open = offers.filter((o) => o.status === 'made');
  if (!open.length) return null;
  return open.reduce((a, b) => (+new Date(b.createdAt) > +new Date(a.createdAt) ? b : a));
}

export type OfferMove =
  | { kind: 'make'; by: OfferBy; amountPaise: number }
  | { kind: 'counter'; offerId: string; amountPaise: number }
  | { kind: 'accept'; offerId: string }
  | { kind: 'reject'; offerId: string }
  | { kind: 'withdraw'; offerId: string };

export type OfferPlan =
  | { ok: true; updates: { id: string; status: OfferStatus }[]; insert?: { madeBy: OfferBy; amountPaise: number; parentOfferId: string | null }; acceptedAmountPaise?: number }
  | { ok: false; error: string };

/**
 * Plans an offer move against the current ladder. Rules:
 * one offer is open at a time; a counter comes from the other side and closes the open one as 'countered';
 * only the other side can accept or reject; only the maker can withdraw.
 */
export function planOfferMove(dealType: DealType, offers: readonly OfferLike[], move: OfferMove, dealStatus: DealStatus = 'open'): OfferPlan {
  if (dealStatus !== 'open') return { ok: false, error: 'This deal is closed' };
  const open = openOffer(offers);
  if (move.kind === 'make') {
    if (!partiesFor(dealType).includes(move.by)) return { ok: false, error: `Pick ${partiesFor(dealType).join(' or ')}` };
    if (!(move.amountPaise > 0)) return { ok: false, error: 'Enter an amount' };
    if (open) return { ok: false, error: 'An offer is already waiting for an answer. Counter, accept or reject it first.' };
    if (offers.some((o) => o.status === 'accepted')) return { ok: false, error: 'An offer is already accepted' };
    return { ok: true, updates: [], insert: { madeBy: move.by, amountPaise: move.amountPaise, parentOfferId: null } };
  }
  const target = offers.find((o) => o.id === move.offerId);
  if (!target) return { ok: false, error: 'Offer not found' };
  if (target.status !== 'made' || target.id !== open?.id) return { ok: false, error: 'That offer is no longer open' };
  switch (move.kind) {
    case 'counter':
      if (!(move.amountPaise > 0)) return { ok: false, error: 'Enter an amount' };
      if (move.amountPaise === target.amountPaise) return { ok: false, error: 'Same amount as the offer. Accept it instead.' };
      return {
        ok: true,
        updates: [{ id: target.id, status: 'countered' }],
        insert: { madeBy: counterParty(dealType, target.madeBy), amountPaise: move.amountPaise, parentOfferId: target.id },
      };
    case 'accept':
      return { ok: true, updates: [{ id: target.id, status: 'accepted' }], acceptedAmountPaise: target.amountPaise };
    case 'reject':
      return { ok: true, updates: [{ id: target.id, status: 'rejected' }] };
    case 'withdraw':
      return { ok: true, updates: [{ id: target.id, status: 'withdrawn' }] };
  }
}

/** Gap between the latest client-side and owner-side amounts (positive means the client is below). */
export function offerGap(dealType: DealType, offers: readonly OfferLike[]): number | null {
  const [client, owner] = partiesFor(dealType);
  const latest = (by: OfferBy) =>
    [...offers].filter((o) => o.madeBy === by && o.status !== 'withdrawn').sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
  const c = latest(client);
  const o = latest(owner);
  return c && o ? o.amountPaise - c.amountPaise : null;
}

export function formatDealCode(n: number): string {
  return `D-${n}`;
}

export function parseDealCode(code: string): number | null {
  const m = /^D-(\d+)$/.exec(code);
  return m ? Number(m[1]) : null;
}

/**
 * Reads an amount the way people type it in India: "2,15,00,000", "2.15 cr", "85 L", "85k", "₹ 90,000".
 * Returns paise, or null when it is not a positive amount.
 */
export function parseRupees(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/[₹,\s]/g, '').replace(/^rs\.?/, '');
  const m = /^(\d+(?:\.\d+)?)(cr|crore|crores|l|lac|lakh|lakhs|k|thousand)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? '';
  const mult = unit.startsWith('c') ? 1e7 : unit.startsWith('l') ? 1e5 : unit.startsWith('k') || unit === 'thousand' ? 1e3 : 1;
  const paise = Math.round(n * mult * 100);
  return paise > 0 ? paise : null;
}
