import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { sql } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NewBookingForm } from '@/modules/bookings/components/new-booking-form';
import { newBookingOptions } from '@/modules/bookings/queries';

export const metadata: Metadata = { title: 'New booking' };

type SP = Promise<{ unit?: string; lead?: string }>;
const uuid = /^[0-9a-f-]{36}$/;

async function Body({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  if (!can(s, 'bookings', 'create')) {
    return <p className="px-6 py-10 text-fg-muted">Bookings are created by accounts or a director. <Link className="text-primary underline" href="/app/bookings">Back to bookings</Link></p>;
  }
  const sp = await searchParams;
  const options = await newBookingOptions(s);
  const unitId = sp.unit && uuid.test(sp.unit) ? sp.unit : undefined;
  const projectId = unitId ? options.projects.find((p) => p.units.some((u) => u.id === unitId))?.id : undefined;
  let applicant: { leadId: string; contactId: string; label: string } | undefined;
  if (sp.lead && uuid.test(sp.lead)) {
    const rows = (await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) =>
      tx.execute(sql`select l.id, l.contact_id, c.full_name || ' (' || l.code || ')' as label from leads l join contacts c on c.id = l.contact_id where l.id = ${sp.lead}`),
    )) as unknown as { id: string; contact_id: string; label: string }[];
    if (rows[0]) applicant = { leadId: rows[0].id, contactId: rows[0].contact_id, label: rows[0].label };
  }
  return (
    <>
      <PageHeader title="New booking" description="Cost sheet, applicants and plan. KYC, approval and e-sign follow on the booking page." />
      <div className="px-4 pb-8 md:px-6">
        <NewBookingForm options={options} initial={{ ...(projectId ? { projectId } : {}), ...(unitId ? { unitId } : {}), ...(applicant ? { applicant } : {}) }} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-40" /><Skeleton className="h-64 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
