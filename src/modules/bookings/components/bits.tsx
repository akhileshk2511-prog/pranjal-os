'use client';
// Small shared pieces for the money screens: a native select styled like Input, a status badge and an action runner.
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import type { ActionResult } from '@/lib/action';
import { cn } from '@/lib/utils';

export const fieldClass =
  'flex h-9 w-full min-w-0 rounded-sm border border-border bg-surface px-3 text-ui text-fg transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50 max-md:h-11 max-md:text-body';

export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn(fieldClass, 'pr-8', className)} {...props} />;
}

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'accent';
const TONE: Record<string, Tone> = {
  draft: 'neutral', kyc_pending: 'warning', pending_approval: 'info', approved: 'brand', confirmed: 'success', cancelled: 'neutral',
  raised: 'info', sent: 'info', partially_paid: 'warning', paid: 'success', overdue: 'danger',
  pending: 'warning', cleared: 'success', bounced: 'danger', refunded: 'neutral', failed: 'danger',
  projected: 'neutral', due: 'warning', invoiced: 'info', settled: 'success', issued: 'info', void: 'neutral',
  verified: 'success', rejected: 'danger', signed: 'success', not_sent: 'neutral', declined: 'danger', expired: 'neutral',
};
const LABEL: Record<string, string> = {
  kyc_pending: 'KYC pending', pending_approval: 'Waiting for approval', partially_paid: 'Part paid', not_sent: 'Not sent',
};
export const statusLabel = (s: string) => LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant={TONE[status] ?? 'neutral'} className={className} data-status={status}>
      {statusLabel(status)}
    </Badge>
  );
}

/** Runs a server action: toasts the error or the success text and refreshes the page data. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const run = React.useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, ok?: string | ((d: T) => string), after?: (d: T) => void) =>
      start(async () => {
        const r = await fn();
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        if (ok) toast.success(typeof ok === 'function' ? ok(r.data) : ok);
        after?.(r.data);
        router.refresh();
      }),
    [router],
  );
  return { run, pending };
}

export function Section({ title, actions, children, className, testId }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <section className={cn('rounded-lg border border-border bg-surface', className)} data-testid={testId}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="font-display text-h4 font-semibold">{title}</h2>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Rupees typed by a person, to paise. Accepts 5,00,000 or 500000 or 5 lakh style digits only. */
export function rupeesToPaise(v: string): number {
  const n = Number(v.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
