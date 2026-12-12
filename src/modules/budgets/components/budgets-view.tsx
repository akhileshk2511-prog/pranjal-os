'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatINR } from '@/lib/format';
import { NativeSelect, rupeesToPaise, StatusBadge, useRun } from '@/modules/bookings/components/bits';
import { decideBudget, requestBudget } from '../actions';
import type { BudgetRow } from '../queries';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';

export function BudgetsView({ rows, campaigns, canRequest, canApprove, userId, today }: { rows: BudgetRow[]; campaigns: { id: string; name: string }[]; canRequest: boolean; canApprove: boolean; userId: string; today: string }) {
  const { run, pending } = useRun();
  const [campaignId, setCampaignId] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [start, setStart] = React.useState(today);
  const [end, setEnd] = React.useState(today);
  const [why, setWhy] = React.useState('');
  return (
    <div className="grid gap-4">
      {canRequest ? (
        <form
          className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-4"
          data-testid="budget-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => requestBudget({ campaignId: campaignId || null, amountPaise: rupeesToPaise(amount), periodStart: start, periodEnd: end, justification: why }), (d) => (d.approver === 'director' ? 'Sent to a director for approval' : 'Sent to your manager for approval'), () => {
              setAmount('');
              setWhy('');
            });
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="bg-campaign">Campaign</Label>
            <NativeSelect id="bg-campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
              <option value="">General marketing</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="bg-amount">Amount (₹)</Label>
            <Input id="bg-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="bg-start">From</Label>
            <Input id="bg-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="bg-end">To</Label>
            <Input id="bg-end" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required />
          </div>
          <div className="grid gap-1 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="bg-why">Why</Label>
            <Textarea id="bg-why" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} required minLength={5} />
          </div>
          <div className="flex items-end"><Button size="sm" type="submit" disabled={pending}>Ask for budget</Button></div>
          <p className="text-ui-sm text-fg-muted sm:col-span-2 lg:col-span-4">Managers approve up to ₹1,00,000. Larger amounts go to a director.</p>
        </form>
      ) : null}
      {!rows.length ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No budget requests yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-ui" data-testid="budgets-table">
            <thead>
              <tr className="border-b border-border">
                <th className={th}>Campaign</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th}>Period</th>
                <th className={th}>Asked by</th>
                <th className={th}>Why</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id} className="border-b border-border/60" data-budget={b.id}>
                  <td className={td}>{b.campaign ?? 'General marketing'}</td>
                  <td className={`${td} text-right tabular-nums`}>{formatINR(b.amountPaise)}</td>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(b.periodStart)} to {formatDate(b.periodEnd)}</td>
                  <td className={td}>{b.requestedBy}</td>
                  <td className={`${td} max-w-72 text-fg-muted`}>{b.justification}</td>
                  <td className={td}>
                    <StatusBadge status={b.status} />
                    {b.decidedBy ? <div className="text-ui-sm text-fg-muted">by {b.decidedBy}{b.note ? `: ${b.note}` : ''}</div> : null}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    {canApprove && b.status === 'pending' && b.requestedById !== userId ? (
                      <div className="flex gap-1">
                        <Button size="sm" disabled={pending} onClick={() => run(() => decideBudget({ id: b.id, decision: 'approved' }), 'Budget approved')}>Approve</Button>
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => decideBudget({ id: b.id, decision: 'rejected' }), 'Budget rejected')}>Reject</Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
