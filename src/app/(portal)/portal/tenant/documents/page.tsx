import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { requirePortalSession } from '@/modules/portal/auth';
import { myBookings, myDocuments } from '@/modules/portal/buyer/queries';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { Empty, SectionTitle, TenantFrame } from '@/modules/portal/tenant/frame';
import { tenantLeases } from '@/modules/portal/tenant/queries';

export const metadata = { title: 'Documents' };

async function Body() {
  const s = await requirePortalSession(['tenant', 'buyer']);
  const [leases, bookings, kyc] = await Promise.all([tenantLeases(s), myBookings(s), myDocuments(s)]);
  const files: { key: string; label: string; href: string }[] = [
    ...leases.filter((l) => l.agreementUrl).map((l) => ({ key: `a-${l.id}`, label: `Leave and licence agreement, ${l.code}`, href: l.agreementUrl! })),
    ...bookings.flatMap((b) => [
      { key: `bf-${b.id}`, label: `Booking form, ${b.code}`, href: `/portal/tenant/pdf/booking-form/${b.id}` },
      ...(b.costSheetId ? [{ key: `cs-${b.id}`, label: `Cost sheet, ${b.code}`, href: `/portal/tenant/pdf/cost-sheet/${b.costSheetId}` }] : []),
    ]),
  ];
  return (
    <TenantFrame session={s} active="/portal/tenant/documents">
      <h1 className="mb-4 font-display text-h2 font-bold">Documents</h1>
      <SectionTitle>Agreements and forms</SectionTitle>
      {files.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="doc-files">
          {files.map((f) => (
            <li key={f.key} className="p-3 text-ui">
              <a href={f.href} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">
                {f.label}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Agreements and booking papers will show up here.</Empty>
      )}
      <SectionTitle>Your KYC</SectionTitle>
      {kyc.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="doc-kyc">
          {kyc.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 p-3 text-ui">
              <span>
                {d.label}
                {d.numberMasked ? <span className="text-fg-muted"> {d.numberMasked}</span> : null}
              </span>
              <Badge variant={d.status === 'verified' ? 'success' : d.status === 'rejected' ? 'danger' : 'neutral'}>
                {d.status === 'verified' ? 'Verified' : d.status === 'rejected' ? 'Please upload again' : 'Being checked'}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No KYC documents on file. Only masked numbers are ever shown here.</Empty>
      )}
    </TenantFrame>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
