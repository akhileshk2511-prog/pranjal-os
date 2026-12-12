// Finance PDFs for the signed-in tenant or buyer: only documents on their own bookings. Rendered on request.
import { withOrg } from '@/db/client';
import { getPortalSession } from '@/modules/portal/auth';
import { ownsFinanceDoc } from '@/modules/portal/buyer/queries';
import { bookingFormPdf, costSheetPdf, demandPdf, receiptPdf } from '@/modules/payments/documents';

const KINDS = ['demand', 'receipt', 'booking-form', 'cost-sheet'] as const;
type Kind = (typeof KINDS)[number];

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const s = await getPortalSession();
  if (!s || (s.kind !== 'tenant' && s.kind !== 'buyer')) return new Response('Sign in first', { status: 401 });
  if (!KINDS.includes(kind as Kind) || !/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  const pdf = await withOrg({ orgId: s.orgId, userId: null }, async (tx) => {
    if (!(await ownsFinanceDoc(tx, s.contactId, kind as Kind, id))) return null;
    switch (kind as Kind) {
      case 'demand':
        return (await demandPdf(tx, s.orgId, id))?.pdf ?? null;
      case 'receipt':
        return receiptPdf(tx, s.orgId, id);
      case 'booking-form':
        return (await bookingFormPdf(tx, s.orgId, id).catch(() => null))?.pdf ?? null;
      default:
        return costSheetPdf(tx, s.orgId, id);
    }
  });
  if (!pdf) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${kind}-${id.slice(-6)}.pdf"`, 'cache-control': 'private, no-store' },
  });
}
