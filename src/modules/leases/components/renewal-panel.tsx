'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatDate, formatINR } from '@/lib/format';
import { createRenewal } from '../actions';
import { renewalDraft, type RenewalDraftInput } from '../service';
import { inputCls } from './pickers';

/** Renewal terms worked out in the browser (same function the server uses), then saved as a draft lease. */
export function RenewalPanel({ id, terms, renewedTo, canCreate }: { id: string; terms: RenewalDraftInput & { months: number }; renewedTo: { id: string; code: string } | null; canCreate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [months, setMonths] = useState(String(terms.months));
  const [pct, setPct] = useState(String(terms.escalationPercent ?? 5));
  if (renewedTo) {
    return (
      <p className="text-ui">
        Renewal drafted as <Link href={`/app/leases/${renewedTo.id}`} className="font-medium underline">{renewedTo.code}</Link>.
      </p>
    );
  }
  const m = Math.min(Math.max(Number(months) || terms.months, 1), 60);
  const p = Math.min(Math.max(Number(pct) || 0, 0), 50);
  const d = renewalDraft(terms, { months: m, increasePercent: p });
  return (
    <div className="flex flex-col gap-3" data-testid="renewal-panel">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-ui">
          <span className="font-medium">New term (months)</span>
          <input inputMode="numeric" className={inputCls} value={months} onChange={(e) => setMonths(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-ui">
          <span className="font-medium">Rent increase (%)</span>
          <input inputMode="decimal" className={inputCls} value={pct} onChange={(e) => setPct(e.target.value)} data-testid="renewal-pct" />
        </label>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-ui">
        <dt className="text-fg-muted">Runs</dt>
        <dd className="tnum">{formatDate(d.startDate)} to {formatDate(d.endDate)}</dd>
        <dt className="text-fg-muted">New rent</dt>
        <dd className="tnum font-medium" data-testid="renewal-rent">{formatINR(d.rentPaiseMonthly)} a month</dd>
        <dt className="text-fg-muted">Deposit</dt>
        <dd className="tnum">{formatINR(d.depositPaise)} (carried over)</dd>
      </dl>
      {canCreate && (
        <Button
          size="sm"
          className="self-start"
          disabled={pending}
          data-testid="create-renewal"
          onClick={() =>
            start(async () => {
              const r = await createRenewal({ id, months: m, increasePercent: p });
              if (!r.ok) toast.error(r.error);
              else {
                toast.success(`Renewal ${r.data.code} drafted`);
                router.push(`/app/leases/${r.data.id}`);
              }
            })
          }
        >
          Draft the renewal
        </Button>
      )}
    </div>
  );
}
