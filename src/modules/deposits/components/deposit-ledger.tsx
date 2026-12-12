'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatDate, formatINR, parseINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LedgerGroup } from '@/modules/leases/types';
import { proofUrl, recordDepositEvent, shareDepositStatement, uploadDepositProof } from '../actions';
import { ACCOUNT_LABEL, EVENT_LABEL, type DepositSummary, type Holder } from '../service';

const inputCls = 'h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg max-md:h-11';
type Ev = 'received' | 'transferred_to_landlord' | 'deduction' | 'refund';

function Tile({ label, value, tone, testId }: { label: string; value: number; tone?: 'muted' | 'warn'; testId?: string }) {
  return (
    <div className="rounded-sm border border-border p-3">
      <div className="text-ui-sm text-fg-muted">{label}</div>
      <div className={cn('tnum mt-0.5 font-display text-h4 font-semibold', tone === 'warn' && value > 0 ? 'text-warning-text' : 'text-fg')} data-testid={testId}>{formatINR(value)}</div>
    </div>
  );
}

export function DepositLedger({
  leaseId,
  leaseStatus,
  today,
  summary,
  groups,
  canRecord,
  canShare,
}: {
  leaseId: string;
  leaseStatus: string;
  today: string;
  summary: DepositSummary;
  groups: LedgerGroup[];
  canRecord: boolean;
  canShare: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<Ev | null>(null);
  const [amount, setAmount] = useState('');
  const [holder, setHolder] = useState<Holder>('held_by_pranjal');
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<{ mediaId: string; filename: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const ended = leaseStatus === 'expired' || leaseStatus === 'terminated' || leaseStatus === 'notice_period';

  function openForm(ev: Ev) {
    setOpen(ev);
    setError(null);
    setReference('');
    setNote('');
    setProof(null);
    setDate(today);
    const held = summary.heldByUsPaise > 0 ? 'held_by_pranjal' : summary.heldByLandlordPaise > 0 ? 'held_by_landlord' : 'held_by_pranjal';
    setHolder(ev === 'received' ? 'held_by_pranjal' : held);
    const amt = ev === 'received' ? summary.pendingPaise : ev === 'transferred_to_landlord' ? summary.heldByUsPaise : ev === 'refund' ? (held === 'held_by_pranjal' ? summary.heldByUsPaise : summary.heldByLandlordPaise) : 0;
    setAmount(amt ? String(amt / 100) : '');
  }

  async function upload(f: File) {
    const fd = new FormData();
    fd.set('file', f);
    const r = await uploadDepositProof(fd);
    if (!r.ok) toast.error(r.error);
    else setProof(r.data);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!open) return;
    const amountPaise = parseINR(amount);
    if (!amountPaise) {
      setError('Enter an amount like 1,50,000 or 1.5 L');
      return;
    }
    start(async () => {
      const r = await recordDepositEvent({ leaseId, event: open, amountPaise, holder, occurredOn: date, reference: reference || null, note: note || null, proofMediaId: proof?.mediaId ?? null });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(`${EVENT_LABEL[open]} recorded. Receipt ${r.data.receiptNo}`);
      setOpen(null);
      router.refresh();
    });
  }

  function share() {
    start(async () => {
      const r = await shareDepositStatement({ leaseId, to: ['tenant', 'landlord'] });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const sent = r.data.sent.map((s) => s.role).join(' and ');
      const skipped = r.data.skipped.map((s) => `${s.role} (${s.reason})`).join(', ');
      toast.success(sent ? `Statement sent on WhatsApp to the ${sent}` : 'Nothing sent', { description: skipped ? `Skipped: ${skipped}` : undefined });
      router.refresh();
    });
  }

  async function viewProof(g: LedgerGroup) {
    const url = await proofUrl(leaseId, g.entryGroupId);
    if (url) window.open(url, '_blank', 'noopener');
    else toast.error('Proof not found');
  }

  return (
    <div className="flex flex-col gap-4" data-testid="deposit-ledger">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Tile label="Agreed" value={summary.agreedPaise} />
        <Tile label="Still to collect" value={summary.pendingPaise} tone="warn" testId="deposit-pending" />
        <Tile label="Held by us" value={summary.heldByUsPaise} testId="deposit-held-us" />
        <Tile label="Held by landlord" value={summary.heldByLandlordPaise} testId="deposit-held-landlord" />
        {summary.deductionsPaise > 0 && <Tile label="Deductions" value={summary.deductionsPaise} />}
        {summary.refundedPaise > 0 && <Tile label="Refunded" value={summary.refundedPaise} testId="deposit-refunded" />}
      </div>
      {summary.settled && <p className="rounded-sm bg-success/10 px-3 py-2 text-ui text-success-text" data-testid="deposit-settled">Deposit fully settled.</p>}

      <div className="flex flex-wrap gap-2">
        {canRecord && summary.pendingPaise > 0 && <Button size="sm" variant="secondary" onClick={() => openForm('received')} data-testid="deposit-receive">Record deposit received</Button>}
        {canRecord && summary.heldByUsPaise > 0 && <Button size="sm" variant="secondary" onClick={() => openForm('transferred_to_landlord')}>Passed to landlord</Button>}
        {canRecord && summary.refundablePaise > 0 && ended && <Button size="sm" variant="secondary" onClick={() => openForm('deduction')}>Deduction</Button>}
        {canRecord && summary.refundablePaise > 0 && ended && <Button size="sm" variant="secondary" onClick={() => openForm('refund')} data-testid="deposit-refund">Refund to tenant</Button>}
        {canShare && groups.length > 0 && <Button size="sm" variant="subtle" disabled={pending} onClick={share} data-testid="deposit-share">Share statement with tenant and landlord</Button>}
      </div>

      {open && (
        <form onSubmit={submit} className="grid gap-3 rounded-sm border border-border p-3 sm:grid-cols-2" data-testid="deposit-form">
          <h3 className="font-medium sm:col-span-2">{EVENT_LABEL[open]}</h3>
          <label className="flex flex-col gap-1 text-ui">
            <span>Amount</span>
            <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="deposit-amount" />
          </label>
          <label className="flex flex-col gap-1 text-ui">
            <span>Date</span>
            <input type="date" className={inputCls} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </label>
          {open !== 'transferred_to_landlord' && (
            <label className="flex flex-col gap-1 text-ui">
              <span>{open === 'received' ? 'Paid to' : 'Paid from'}</span>
              <select className={inputCls} value={holder} onChange={(e) => setHolder(e.target.value as Holder)}>
                <option value="held_by_pranjal">{ACCOUNT_LABEL.held_by_pranjal}</option>
                <option value="held_by_landlord">{open === 'received' ? 'Landlord directly' : ACCOUNT_LABEL.held_by_landlord}</option>
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1 text-ui">
            <span>{open === 'refund' ? 'UTR or cheque number' : 'Reference (UTR, cheque)'}</span>
            <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} data-testid="deposit-reference" />
          </label>
          <label className="flex flex-col gap-1 text-ui sm:col-span-2">
            <span>{open === 'deduction' ? 'What is it for' : 'Note'}</span>
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </label>
          {(open === 'refund' || open === 'received') && (
            <div className="flex items-center gap-2 text-ui sm:col-span-2">
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} data-testid="deposit-proof-file" />
              <Button type="button" size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>{proof ? 'Replace proof' : 'Attach proof'}</Button>
              {proof && <span className="text-fg-muted" data-testid="deposit-proof-name">{proof.filename}</span>}
            </div>
          )}
          {error && <p className="text-ui text-danger-text sm:col-span-2" data-testid="deposit-error">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={pending} data-testid="deposit-save">Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
          </div>
        </form>
      )}

      {groups.length ? (
        <div className="overflow-x-auto rounded-sm border border-border">
          <table className="w-full text-ui" data-testid="ledger-table">
            <thead className="bg-neutral-50 text-left text-ui-sm text-fg-muted dark:bg-surface-raised">
              <tr>
                <th className="px-3 py-1.5 font-medium">Date</th>
                <th className="px-3 py-1.5 font-medium">Entry</th>
                <th className="px-3 py-1.5 font-medium">Debit</th>
                <th className="px-3 py-1.5 font-medium">Credit</th>
                <th className="px-3 py-1.5 text-right font-medium">Amount</th>
                <th className="px-3 py-1.5 font-medium">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const dr = g.lines.find((l) => l.side === 'debit');
                const cr = g.lines.find((l) => l.side === 'credit');
                return (
                  <tr key={g.entryGroupId} className="border-t border-border align-top" data-testid="ledger-row">
                    <td className="tnum px-3 py-1.5">{formatDate(g.occurredAt)}</td>
                    <td className="px-3 py-1.5">
                      <div>{EVENT_LABEL[g.event]}</div>
                      <div className="text-caption text-fg-muted">{[g.reference ? `Ref ${g.reference}` : null, g.note, g.byName].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="px-3 py-1.5">{dr ? ACCOUNT_LABEL[dr.account] : ''}</td>
                    <td className="px-3 py-1.5">{cr ? ACCOUNT_LABEL[cr.account] : ''}</td>
                    <td className="tnum px-3 py-1.5 text-right">{formatINR(g.amountPaise)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      <Link href={`/app/leases/${leaseId}/receipt/${g.entryGroupId}`} className="text-primary hover:underline">{g.receiptNo}</Link>
                      {g.hasProof && <button type="button" className="ml-2 text-ui-sm text-fg-muted underline" onClick={() => void viewProof(g)}>Proof</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-ui text-fg-muted">Nothing recorded yet. Record the deposit when the tenant pays it.</p>
      )}
    </div>
  );
}
