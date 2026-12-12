'use client';
// Client parts of the Money screens: demands and payments, commissions board, invoices, expenses.
import Link from 'next/link';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, formatINR } from '@/lib/format';
import { NativeSelect, rupeesToPaise, StatusBadge, statusLabel, useRun } from '@/modules/bookings/components/bits';
import { createInvoice, moveCommission, setInvoiceStatus } from '@/modules/commissions/actions';
import { createExpense, deleteExpense } from '@/modules/expenses/actions';
import { CATEGORY_LABEL, EXPENSE_CATEGORIES, type ExpenseCategory } from '@/modules/expenses/categories';
import { sendDemand, setPaymentStatus } from '../actions';
import type { CommissionRow, DemandRow, ExpenseRow, InvoiceRow, PaymentRow } from '../queries';

const pdf = (kind: string, id: string) => `/api/finance/pdf/${kind}/${id}`;
const th = 'py-2 pr-3 text-left font-medium text-fg-muted';
const td = 'py-2 pr-3 align-top';

export function DemandsTable({ rows, canSend }: { rows: DemandRow[]; canSend: boolean }) {
  const { run, pending } = useRun();
  if (!rows.length) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No demands here.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-ui" data-testid="demands-table">
        <thead>
          <tr className="border-b border-border">
            <th className={th}>Demand</th>
            <th className={th}>Customer</th>
            <th className={th}>Stage</th>
            <th className={`${th} text-right`}>Due amount</th>
            <th className={`${th} text-right`}>Paid</th>
            <th className={th}>Due date</th>
            <th className={th}>Status</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} className="border-b border-border/60">
              <td className={td}><a className="font-medium text-primary hover:underline" href={pdf('demand', d.id)} target="_blank" rel="noreferrer">{d.code}</a><span className="block text-small text-fg-muted"><Link className="hover:underline" href={`/app/bookings/${d.bookingId}`}>{d.bookingCode}</Link></span></td>
              <td className={td}>{d.customer}<span className="block text-small text-fg-muted">{d.unit}</span></td>
              <td className={td}>{d.stage ?? 'Instalment'}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(d.amountPaise + d.gstPaise)}{d.interestPaise > 0 ? <span className="block text-small text-danger-text">+ {formatINR(d.interestPaise)} interest</span> : null}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(d.paidPaise)}</td>
              <td className={td}>{formatDate(d.dueDate)}</td>
              <td className={td}><StatusBadge status={d.status} />{d.sentChannels.length ? <span className="block text-small text-fg-muted">Sent: {d.sentChannels.join(', ')}</span> : null}</td>
              <td className={`${td} text-right`}>
                {canSend && d.status !== 'paid' && d.status !== 'cancelled' ? (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => sendDemand({ id: d.id, channels: ['whatsapp', 'email'] }), (r) => `Sent on ${r.sent.join(' and ')}`)}>{d.sentChannels.length ? 'Remind' : 'Send'}</Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PaymentsTable({ rows, canEdit }: { rows: PaymentRow[]; canEdit: boolean }) {
  const { run, pending } = useRun();
  if (!rows.length) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No payments yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-ui" data-testid="payments-list">
        <thead>
          <tr className="border-b border-border">
            <th className={th}>Received</th>
            <th className={th}>From</th>
            <th className={th}>Against</th>
            <th className={th}>Mode</th>
            <th className={`${th} text-right`}>Amount</th>
            <th className={`${th} text-right`}>of which GST</th>
            <th className={th}>Status</th>
            <th className={th}>Receipt</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="border-b border-border/60">
              <td className={td}>{p.receivedAt ? formatDate(p.receivedAt) : ''}</td>
              <td className={td}>{p.customer ?? ''}</td>
              <td className={td}>{p.bookingId ? <Link className="text-primary hover:underline" href={`/app/bookings/${p.bookingId}`}>{p.bookingCode}</Link> : null}{p.demand ? <span className="text-fg-muted"> {p.demand}</span> : null}</td>
              <td className={td}>{p.mode.toUpperCase()}{p.reference ? <span className="block text-small text-fg-muted">{p.reference}</span> : null}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(p.amountPaise)}</td>
              <td className={`${td} text-right tabular-nums text-fg-muted`}>{p.gstPaise ? formatINR(p.gstPaise) : ''}</td>
              <td className={td}><StatusBadge status={p.status} /></td>
              <td className={td}>
                {p.receipt ? <a className="text-primary hover:underline" href={pdf('receipt', p.id)} target="_blank" rel="noreferrer">{p.receipt}</a> : null}
                {canEdit && p.status === 'pending' ? (
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setPaymentStatus({ id: p.id, status: 'cleared' }), 'Cleared')}>Cleared</Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setPaymentStatus({ id: p.id, status: 'bounced' }), 'Marked bounced')}>Bounced</Button>
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const COLUMNS = ['projected', 'due', 'invoiced', 'paid', 'settled'] as const;

export function CommissionBoard({ rows, canEdit, canInvoice }: { rows: CommissionRow[]; canEdit: boolean; canInvoice: boolean }) {
  const { run, pending } = useRun();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [billTo, setBillTo] = React.useState('Sample Developers Pvt Ltd (demo)');
  const [gstin, setGstin] = React.useState('');
  const totals = Object.fromEntries(COLUMNS.map((c) => [c, rows.filter((r) => r.status === c).reduce((s, r) => s + r.amountPaise, 0)]));
  return (
    <div className="grid gap-4">
      {canInvoice && picked.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-primary/40 bg-brand-50 p-3 dark:bg-surface-raised" data-testid="invoice-bar">
          <div className="grid gap-1">
            <Label htmlFor="inv-bill">Bill to</Label>
            <Input id="inv-bill" value={billTo} onChange={(e) => setBillTo(e.target.value)} className="w-72" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="inv-gstin">Their GSTIN (optional)</Label>
            <Input id="inv-gstin" value={gstin} onChange={(e) => setGstin(e.target.value)} className="w-52" />
          </div>
          <Button
            size="sm"
            disabled={pending}
            data-testid="create-invoice"
            onClick={() => run(() => createInvoice({ commissionIds: picked, billToName: billTo, gstin: gstin.trim() || null }), (d) => `Invoice ${d.code} issued`, () => setPicked([]))}
          >
            Raise invoice for {picked.length}
          </Button>
        </div>
      ) : null}
      <div className="grid gap-3 overflow-x-auto md:grid-cols-5" data-testid="commission-board">
        {COLUMNS.map((col) => (
          <section key={col} className="min-w-56 rounded-lg border border-border bg-neutral-50/50 dark:bg-surface" data-column={col}>
            <header className="flex items-baseline justify-between border-b border-border px-3 py-2">
              <h2 className="font-medium">{statusLabel(col)}</h2>
              <span className="text-small tabular-nums text-fg-muted">{formatINR(totals[col] ?? 0)}</span>
            </header>
            <ul className="grid gap-2 p-2">
              {rows.filter((r) => r.status === col).map((r) => (
                <li key={r.id} className="rounded-md border border-border bg-surface p-2 text-ui" data-testid="commission-card" data-beneficiary={r.beneficiary}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{r.who ?? statusLabel(r.beneficiary)}</span>
                    <span className="tabular-nums">{formatINR(r.amountPaise)}</span>
                  </div>
                  <div className="text-small text-fg-muted">
                    {statusLabel(r.beneficiary)}. {r.bookingId ? <Link className="hover:underline" href={`/app/bookings/${r.bookingId}`}>{r.bookingCode}</Link> : null} {r.label}
                    {r.tdsPaise ? `. TDS ${formatINR(r.tdsPaise)}` : ''}
                    {r.invoiceCode ? `. Invoice ${r.invoiceCode}` : ''}
                  </div>
                  {canInvoice && r.beneficiary === 'firm' && r.status === 'due' ? (
                    <label className="mt-1 flex items-center gap-2 text-small">
                      <input type="checkbox" checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} />
                      Add to invoice
                    </label>
                  ) : null}
                  {canEdit && r.beneficiary !== 'firm' && r.status === 'due' ? (
                    <Button size="sm" variant="ghost" className="mt-1" disabled={pending} onClick={() => run(() => moveCommission({ id: r.id, to: 'paid' }), 'Payout recorded')}>Mark paid</Button>
                  ) : null}
                  {canEdit && r.status === 'paid' ? (
                    <Button size="sm" variant="ghost" className="mt-1" disabled={pending} onClick={() => run(() => moveCommission({ id: r.id, to: 'settled' }), 'Settled')}>Mark settled</Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export function InvoicesTable({ rows, canEdit }: { rows: InvoiceRow[]; canEdit: boolean }) {
  const { run, pending } = useRun();
  if (!rows.length) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No invoices yet. Raise one from due brokerage on the commissions board.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-ui" data-testid="invoices-table">
        <thead>
          <tr className="border-b border-border">
            <th className={th}>Invoice</th>
            <th className={th}>Bill to</th>
            <th className={th}>Date</th>
            <th className={`${th} text-right`}>Taxable</th>
            <th className={`${th} text-right`}>GST</th>
            <th className={`${th} text-right`}>Total</th>
            <th className={th}>Status</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id} className="border-b border-border/60">
              <td className={td}><a className="font-medium text-primary hover:underline" href={pdf('invoice', i.id)} target="_blank" rel="noreferrer">{i.code}</a></td>
              <td className={td}>{i.billTo ?? ''}</td>
              <td className={td}>{formatDate(i.issueDate)}{i.dueDate ? <span className="block text-small text-fg-muted">Due {formatDate(i.dueDate)}</span> : null}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(i.subtotalPaise)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(i.taxPaise)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatINR(i.totalPaise)}</td>
              <td className={td}><StatusBadge status={i.status} /></td>
              <td className={`${td} text-right`}>
                {canEdit && (i.status === 'issued' || i.status === 'partially_paid') ? (
                  <span className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setInvoiceStatus({ id: i.id, status: 'paid' }), 'Marked paid')} data-testid="invoice-paid">Mark paid</Button>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setInvoiceStatus({ id: i.id, status: 'void' }), 'Voided')}>Void</Button>
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExpensesView({ rows, canCreate, canDelete, today }: { rows: ExpenseRow[]; canCreate: boolean; canDelete: boolean; today: string }) {
  const { run, pending } = useRun();
  const [category, setCategory] = React.useState<ExpenseCategory>('photography');
  const [vendor, setVendor] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [gst, setGst] = React.useState('');
  const [on, setOn] = React.useState(today);
  const [note, setNote] = React.useState('');
  const total = rows.reduce((s, r) => s + r.amountPaise + r.gstPaise, 0);
  return (
    <div className="grid gap-4">
      {canCreate ? (
        <form
          className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-3 lg:grid-cols-7"
          data-testid="expense-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createExpense({ category, vendor: vendor || null, amountPaise: rupeesToPaise(amount), gstPaise: rupeesToPaise(gst), incurredOn: on, note: note || null }), 'Expense added', () => {
              setVendor('');
              setAmount('');
              setGst('');
              setNote('');
            });
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="ex-cat">Category</Label>
            <NativeSelect id="ex-cat" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ex-vendor">Paid to</Label>
            <Input id="ex-vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ex-amt">Amount (₹)</Label>
            <Input id="ex-amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ex-gst">GST (₹)</Label>
            <Input id="ex-gst" inputMode="numeric" value={gst} onChange={(e) => setGst(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ex-on">Date</Label>
            <Input id="ex-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ex-note">Note</Label>
            <Input id="ex-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button size="sm" type="submit" disabled={pending} data-testid="add-expense">Add expense</Button>
          </div>
        </form>
      ) : null}
      <p className="text-ui text-fg-muted">Total shown: <span className="font-medium text-fg tabular-nums">{formatINR(total)}</span> including GST.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-ui" data-testid="expenses-table">
          <thead>
            <tr className="border-b border-border">
              <th className={th}>Date</th>
              <th className={th}>Category</th>
              <th className={th}>Paid to</th>
              <th className={th}>For</th>
              <th className={`${th} text-right`}>Amount</th>
              <th className={`${th} text-right`}>GST</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border/60">
                <td className={td}>{formatDate(r.incurredOn)}</td>
                <td className={td}>{CATEGORY_LABEL[r.category as ExpenseCategory] ?? r.category}</td>
                <td className={td}>{r.vendor ?? ''}{r.note ? <span className="block text-small text-fg-muted">{r.note}</span> : null}</td>
                <td className={td}>{r.linkedTo ?? ''}</td>
                <td className={`${td} text-right tabular-nums`}>{formatINR(r.amountPaise)}</td>
                <td className={`${td} text-right tabular-nums text-fg-muted`}>{r.gstPaise ? formatINR(r.gstPaise) : ''}</td>
                <td className={`${td} text-right`}>{canDelete ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => deleteExpense({ id: r.id }), 'Removed')}>Remove</Button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
