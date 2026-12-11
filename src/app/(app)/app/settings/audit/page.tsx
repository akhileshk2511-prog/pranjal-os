import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { auditFacets, listAudit } from '@/modules/admin/audit';
import { AuditViewer } from './audit-client';

export const metadata: Metadata = { title: 'Audit log' };

async function Viewer() {
  const session = await requireSession();
  const allowed = (session.isSuperAdmin || session.roleKey === 'director') && can(session, 'audit', 'view');
  if (!allowed) {
    return <p className="px-4 text-ui text-fg-muted md:px-6">Only directors can open the audit log.</p>;
  }
  const [rows, facets] = await Promise.all([listAudit({ limit: 500 }), auditFacets()]);
  return <AuditViewer initialRows={rows} facets={facets} canExport={can(session, 'audit', 'export')} />;
}

export default function AuditPage() {
  return (
    <>
      <PageHeader title="Audit log" description="Every change, export and sign-in, newest first. Times are in IST." />
      <Suspense
        fallback={
          <div className="space-y-2 px-4 md:px-6">
            <Skeleton className="h-9 w-full" />
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        }
      >
        <Viewer />
      </Suspense>
    </>
  );
}
