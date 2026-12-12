// Finance PDFs for signed-in staff: cost sheet, booking form, demand letter, receipt, invoice. Rendered on request.
import { withOrg } from '@/db/client';
import { getSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { bookingFormPdf, costSheetPdf, demandPdf, invoicePdf, receiptPdf } from '@/modules/payments/documents';

const KINDS = { 'cost-sheet': 'bookings', 'booking-form': 'bookings', demand: 'payments', receipt: 'payments', invoice: 'invoices' } as const;

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const s = await getSession();
  if (!s) return new Response('Sign in first', { status: 401 });
  const mod = KINDS[kind as keyof typeof KINDS];
  if (!mod || !/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  if (!can(s, mod, 'view')) return new Response('Not allowed', { status: 403 });
  const pdf = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    switch (kind) {
      case 'cost-sheet':
        return costSheetPdf(tx, s.orgId, id);
      case 'booking-form':
        return (await bookingFormPdf(tx, s.orgId, id).catch(() => null))?.pdf ?? null;
      case 'demand':
        return (await demandPdf(tx, s.orgId, id))?.pdf ?? null;
      case 'receipt':
        return receiptPdf(tx, s.orgId, id);
      default:
        return invoicePdf(tx, s.orgId, id);
    }
  });
  if (!pdf) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${kind}-${id.slice(-6)}.pdf"`, 'cache-control': 'private, no-store' },
  });
}
