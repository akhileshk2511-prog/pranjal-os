import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINRCompact } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { StatusBadge } from '@/modules/bookings/components/bits';
import { listBookings } from '@/modules/bookings/queries';

export const metadata: Metadata = { title: 'Bookings' };

type SP = Promise<{ status?: string }>;
const FILTERS = [
  ['', 'All'],
  ['kyc_pending', 'KYC pending'],
  ['pending_approval', 'Waiting for approval'],
  ['approved', 'Approved'],
  ['confirmed', 'Confirmed'],
  ['cancelled', 'Cancelled'],
] as const;

async function Body({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  const sp = await searchParams;
  const status = FILTERS.some(([k]) => k === sp.status) ? sp.status : undefined;
  const list = await listBookings(s, status || undefined);
  return (
    <>
      <PageHeader
        title="Bookings"
        description="New project bookings from cost sheet to KYC, approval, e-sign and confirmation."
        actions={
          <>
            <Link href="/app/bookings/pricing" className="rounded-md border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">Price lists and plans</Link>
            {can(s, 'bookings', 'create') && (
              <Link href="/app/bookings/new" className="rounded-md bg-primary px-3 py-1.5 text-ui font-medium text-primary-fg hover:bg-primary-hover" data-testid="new-booking">New booking</Link>
            )}
          </>
        }
      />
      <div className="px-4 pb-8 md:px-6">
        <nav className="mb-4 flex flex-wrap gap-1 text-ui" aria-label="Filter by status">
          {FILTERS.map(([k, label]) => (
            <Link key={k} href={k ? `/app/bookings?status=${k}` : '/app/bookings'} aria-current={(status ?? '') === k ? 'page' : undefined} className={cn('rounded-xs px-3 py-1', (status ?? '') === k ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}>
              {label}
            </Link>
          ))}
        </nav>
        {list.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-fg-muted">No bookings here yet.</p>
        ) : (
          <Table data-testid="bookings-table">
            <TableHeader>
              <TableRow>
                <TableHead>Booking</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Project and unit</TableHead>
                <TableHead className="text-right">Agreement value</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Booked</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((b) => (
                <TableRow key={b.id}>
                  <TableCell><Link href={`/app/bookings/${b.id}`} className="font-medium text-primary hover:underline">{b.code}</Link></TableCell>
                  <TableCell>{b.customer}</TableCell>
                  <TableCell>{b.project}, {b.unit}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatINRCompact(b.agreementValuePaise)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatINRCompact(b.receivedPaise)}</TableCell>
                  <TableCell><StatusBadge status={b.status} /></TableCell>
                  <TableCell className="text-fg-muted">{formatDate(b.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-40" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
