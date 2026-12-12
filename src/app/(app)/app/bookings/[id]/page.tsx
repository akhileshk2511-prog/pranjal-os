import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { esignAdapter } from '@/integrations/esign';
import { requireSession } from '@/lib/auth';
import { formatINR } from '@/lib/format';
import { can } from '@/lib/rbac';
import { BookingView } from '@/modules/bookings/components/booking-view';
import { StatusBadge } from '@/modules/bookings/components/bits';
import { bookingDetail } from '@/modules/bookings/queries';

export const metadata: Metadata = { title: 'Booking' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await requireSession();
  if (!can(s, 'bookings', 'view')) notFound();
  const b = await bookingDetail(s, id);
  if (!b) notFound();
  return (
    <>
      <PageHeader
        title={`Booking ${b.code}`}
        description={<span className="inline-flex flex-wrap items-center gap-2">{b.project.name}, {b.unit.label}. Agreement value {formatINR(b.agreementValuePaise)}. <StatusBadge status={b.status} /></span>}
        actions={<Link href="/app/bookings" className="rounded-md border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">All bookings</Link>}
      />
      <div className="px-4 pb-10 md:px-6">
        <BookingView b={b} roleKey={s.roleKey} canEdit={can(s, 'bookings', 'edit')} canPay={can(s, 'payments', 'create')} mockEsign={!esignAdapter().live} />
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}
