'use client';
// Booking page: progress, cost sheet, applicants and KYC, approval chain, e-sign, payments, schedule and commissions.
import Link from 'next/link';
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { recordPayment, sendDemand, setPaymentStatus } from '@/modules/payments/actions';
import {
  cancelBooking, confirmBooking, decideApproval, resendForSignature, simulateSignature, submitForApproval, uploadKyc, verifyKyc,
} from '../actions';
import { canSign, STEPS, type ApproverRole } from '../flow';
import type { BookingDetail } from '../queries';
import { NativeSelect, rupeesToPaise, Section, StatusBadge, statusLabel, useRun } from './bits';

const ROLE_LABEL: Record<ApproverRole, string> = { sales_manager: 'Sales manager', director: 'Director' };
const pdf = (kind: string, id: string) => `/api/finance/pdf/${kind}/${id}`;
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

export function BookingView({ b, roleKey, canEdit, canPay, mockEsign }: { b: BookingDetail; roleKey: string; canEdit: boolean; canPay: boolean; mockEsign: boolean }) {
  const { run, pending } = useRun();
  const cancelled = b.status === 'cancelled';
  const stepIdx = STEPS.indexOf(b.status);
  const open = b.chain.find((c) => c.status === 'pending');

  return (
    <div className="grid gap-4" data-testid="booking-view" data-booking-status={b.status}>
      <ol className="flex flex-wrap gap-2 text-small" aria-label="Booking progress">
        {STEPS.map((st, i) => (
          <li key={st} aria-current={b.status === st ? 'step' : undefined} className={cn('rounded-full border px-3 py-1', cancelled ? 'border-border text-fg-muted' : i < stepIdx ? 'border-success/40 bg-success/10 text-success-text' : i === stepIdx ? 'border-primary bg-primary text-primary-fg' : 'border-border text-fg-muted')}>
            {i + 1}. {statusLabel(st)}
          </li>
        ))}
        {cancelled ? <li className="rounded-full border border-danger/40 bg-danger/10 px-3 py-1 text-danger-text">Cancelled{b.cancelReason ? `: ${b.cancelReason}` : ''}</li> : null}
      </ol>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title="Unit and price"
          actions={b.costSheet ? <a className="text-ui text-primary hover:underline" href={pdf('cost-sheet', b.costSheet.id)} target="_blank" rel="noreferrer">Cost sheet PDF</a> : null}
        >
          <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-ui">
            <dt className="text-fg-muted">Unit</dt>
            <dd>{b.project.name}, {b.unit.label}, floor {b.unit.floor}, {b.unit.carpetSqft.toLocaleString('en-IN')} sq ft carpet</dd>
            {b.project.rera.length ? (<><dt className="text-fg-muted">MahaRERA</dt><dd>{b.project.rera.join(', ')}</dd></>) : null}
            <dt className="text-fg-muted">Plan</dt>
            <dd>{b.plan ?? 'None'}</dd>
            <dt className="text-fg-muted">Lead</dt>
            <dd>{b.lead ? <Link className="text-primary hover:underline" href={`/app/leads/${b.lead.code}`}>{b.lead.code}</Link> : 'None'}</dd>
            <dt className="text-fg-muted">Channel partner</dt>
            <dd>{b.partner ?? 'Direct'}</dd>
          </dl>
          {b.costSheet ? (
            <table className="w-full text-ui">
              <tbody>
                {b.costSheet.lines.map((l) => (
                  <tr key={l.key} className="border-b border-border/60">
                    <td className="px-2 py-1">{l.label}{l.bank ? <span className="block text-small text-fg-muted">{l.bank}</span> : null}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{formatINR(l.amountPaise)}</td>
                    <td className="px-2 py-1 text-right tabular-nums text-fg-muted">{l.gstPaise ? `+ ${formatINR(l.gstPaise)} GST` : ''}</td>
                  </tr>
                ))}
                <tr>
                  <td className="px-2 py-1.5 font-semibold">All inclusive</td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums" colSpan={2}>{formatINR(b.costSheet.totalPaise)}</td>
                </tr>
              </tbody>
            </table>
          ) : null}
        </Section>

        <Section title="Applicants and KYC" testId="kyc-panel" actions={canEdit && (b.status === 'kyc_pending' || b.status === 'draft') ? (
          <Button size="sm" disabled={pending || b.kycGaps.length > 0} onClick={() => run(() => submitForApproval({ id: b.id }), 'Sent for approval')} data-testid="submit-approval">Send for approval</Button>
        ) : null}>
          <ul className="grid gap-3">
            {b.applicants.map((a) => {
              const gap = b.kycGaps.find((g) => g.contactId === a.contactId);
              return (
                <li key={a.contactId} className="rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{a.name}{a.isPrimary ? <span className="ml-2 text-small text-fg-muted">Primary</span> : null}</span>
                    {gap ? <span className="text-small text-warning-text">Missing: {gap.missing.join(', ')}</span> : <span className="text-small text-success-text">KYC complete</span>}
                  </div>
                  <ul className="mt-2 grid gap-1">
                    {b.kyc.filter((k) => k.contactId === a.contactId).map((k) => (
                      <li key={k.id} className="flex flex-wrap items-center gap-2 text-ui">
                        <span className="w-28">{statusLabel(k.kind)}</span>
                        <span className="text-fg-muted">{k.numberMasked ?? ''}</span>
                        <StatusBadge status={k.status} />
                        {canEdit && k.status === 'pending' ? (
                          <span className="ml-auto flex gap-1">
                            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => verifyKyc({ id: k.id, status: 'verified' }), 'Marked verified')}>Verify</Button>
                            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => verifyKyc({ id: k.id, status: 'rejected' }), 'Marked rejected')}>Reject</Button>
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {canEdit && !cancelled && b.status !== 'confirmed' ? <KycUpload bookingId={b.id} contactId={a.contactId} /> : null}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Approval" testId="approval-panel">
          <ol className="grid gap-2">
            {b.chain.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 text-ui">
                <span className="w-6 text-fg-muted">{c.step}.</span>
                <span className="w-32">{ROLE_LABEL[c.role]}</span>
                {c.status === 'planned' ? <span className="text-fg-muted">After KYC</span> : <StatusBadge status={c.status} />}
                {c.note ? <span className="text-fg-muted">{c.note}</span> : null}
              </li>
            ))}
          </ol>
          {b.status === 'pending_approval' && open ? (
            canSign(roleKey, open.role) ? (
              <ApproveBox id={b.id} />
            ) : (
              <p className="mt-3 text-ui text-fg-muted">Waiting for a {ROLE_LABEL[open.role].toLowerCase()}.</p>
            )
          ) : null}
        </Section>

        <Section title="Booking form signature" testId="esign-panel">
          <div className="flex flex-wrap items-center gap-2 text-ui">
            <StatusBadge status={b.esignStatus} />
            {b.status !== 'draft' && b.costSheet ? <a className="text-primary hover:underline" href={pdf('booking-form', b.id)} target="_blank" rel="noreferrer">Booking form PDF</a> : null}
          </div>
          <p className="mt-2 text-ui text-fg-muted">The booking form goes out for e-signature when the last approval is given.</p>
          {canEdit && b.status === 'approved' && b.esignStatus === 'sent' && mockEsign ? (
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => simulateSignature({ id: b.id, outcome: 'signed' }), 'Marked signed')} data-testid="mock-sign">Mark signed (test e-sign)</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => simulateSignature({ id: b.id, outcome: 'declined' }), 'Marked declined')}>Mark declined</Button>
            </div>
          ) : null}
          {canEdit && b.status === 'approved' && (b.esignStatus === 'declined' || b.esignStatus === 'expired' || b.esignStatus === 'not_sent') ? (
            <Button className="mt-3" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => resendForSignature({ id: b.id }), 'Sent for signature')}>Send for signature</Button>
          ) : null}
        </Section>
      </div>

      <Section
        title="Payments"
        testId="payments-panel"
        actions={
          canEdit && b.status === 'approved' ? (
            <Button size="sm" disabled={pending || b.blockers.length > 0} onClick={() => run(() => confirmBooking({ id: b.id }), (d) => `Booking confirmed. ${d.raised} demand(s) raised.`)} data-testid="confirm-booking">Confirm booking</Button>
          ) : null
        }
      >
        <p className="mb-3 text-ui">
          Booking amount {formatINR(b.bookingAmountPaise)}. Cleared so far {formatINR(b.clearedPaise)}.
          {b.status === 'approved' && b.blockers.length ? <span className="text-fg-muted"> To confirm: {b.blockers.join('; ').toLowerCase()}.</span> : null}
        </p>
        {b.payments.length ? (
          <table className="mb-3 w-full text-ui" data-testid="payments-table">
            <thead>
              <tr className="border-b border-border text-left text-fg-muted">
                <th className="px-2 py-1.5 font-medium">Received</th>
                <th className="px-2 py-1.5 font-medium">Mode</th>
                <th className="px-2 py-1.5 font-medium">Against</th>
                <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                <th className="px-2 py-1.5 font-medium">Status</th>
                <th className="px-2 py-1.5 font-medium">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {b.payments.map((p) => (
                <tr key={p.id} className="border-b border-border/60">
                  <td className="px-2 py-1.5">{p.receivedAt ? formatDate(p.receivedAt) : ''}</td>
                  <td className="px-2 py-1.5">{p.mode.toUpperCase()}{p.reference ? <span className="text-fg-muted"> {p.reference}</span> : null}</td>
                  <td className="px-2 py-1.5">{p.demand ?? 'Booking amount'}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(p.amountPaise)}</td>
                  <td className="px-2 py-1.5"><StatusBadge status={p.status} /></td>
                  <td className="px-2 py-1.5">
                    {p.receipt ? <a className="text-primary hover:underline" href={pdf('receipt', p.id)} target="_blank" rel="noreferrer">{p.receipt}</a> : null}
                    {canPay && p.status === 'pending' ? (
                      <span className="flex gap-1">
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setPaymentStatus({ id: p.id, status: 'cleared' }), (d) => `Cleared. Receipt ${d.receiptCode}`)}>Cleared</Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setPaymentStatus({ id: p.id, status: 'bounced' }), 'Marked bounced')}>Bounced</Button>
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {canPay && !cancelled ? <PaymentForm bookingId={b.id} demands={b.schedule.filter((r) => r.demand && r.demand.status !== 'paid' && r.demand.status !== 'cancelled').map((r) => ({ id: r.demand!.id, label: `${r.demand!.code}: ${r.name}`, owed: r.demand!.amountPaise + r.demand!.gstPaise + r.demand!.interestPaise - r.demand!.paidPaise }))} /> : null}
      </Section>

      <Section title="Payment schedule and demands" testId="schedule-panel">
        <table className="w-full text-ui">
          <thead>
            <tr className="border-b border-border text-left text-fg-muted">
              <th className="px-2 py-1.5 font-medium">Stage</th>
              <th className="px-2 py-1.5 text-right font-medium">Amount</th>
              <th className="px-2 py-1.5 text-right font-medium">GST</th>
              <th className="px-2 py-1.5 font-medium">Due</th>
              <th className="px-2 py-1.5 font-medium">Demand</th>
              <th className="px-2 py-1.5" />
            </tr>
          </thead>
          <tbody>
            {b.schedule.map((r) => (
              <tr key={r.stageId} className="border-b border-border/60">
                <td className="px-2 py-1.5">{r.name} <span className="text-fg-muted">({r.percent}%)</span></td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(r.amountPaise)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(r.gstPaise)}</td>
                <td className="px-2 py-1.5">{r.dueDate ? formatDate(r.dueDate) : r.forecastDate ? <span className="text-fg-muted">Expected {formatDate(r.forecastDate)}</span> : <span className="text-fg-muted">On trigger</span>}</td>
                <td className="px-2 py-1.5">
                  {r.demand ? (
                    <span className="flex flex-wrap items-center gap-1">
                      <a className="text-primary hover:underline" href={pdf('demand', r.demand.id)} target="_blank" rel="noreferrer">{r.demand.code}</a>
                      <StatusBadge status={r.demand.status} />
                      {r.demand.interestPaise > 0 ? <span className="text-small text-danger-text">+ {formatINR(r.demand.interestPaise)} interest</span> : null}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-1.5 text-right">
                  {canPay && r.demand && r.demand.status !== 'paid' && r.demand.status !== 'cancelled' ? (
                    <Button size="sm" variant="ghost" disabled={pending} data-testid="send-demand" onClick={() => run(() => sendDemand({ id: r.demand!.id, channels: ['whatsapp', 'email'] }), (d) => `Sent on ${d.sent.join(' and ')}${d.skipped.length ? `. Skipped ${d.skipped.join(', ')}` : ''}`)}>
                      {r.demand.sentChannels.length ? 'Send again' : 'Send'}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Commissions" testId="commissions-panel" actions={<Link className="text-ui text-primary hover:underline" href="/app/commissions">All commissions</Link>}>
        {b.commissions.length === 0 ? (
          <p className="text-fg-muted">No commission rule matched this booking.</p>
        ) : (
          <ul className="grid gap-1 text-ui">
            {b.commissions.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <span className="w-40">{c.who ?? statusLabel(c.beneficiary)}</span>
                <span className="w-32 text-fg-muted">{statusLabel(c.beneficiary)}</span>
                <span className="tabular-nums">{formatINR(c.amountPaise)}</span>
                {c.tdsPaise ? <span className="text-small text-fg-muted">TDS {formatINR(c.tdsPaise)}</span> : null}
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {canEdit && !cancelled ? <CancelBox id={b.id} confirmed={b.status === 'confirmed'} /> : null}
    </div>
  );
}

function KycUpload({ bookingId, contactId }: { bookingId: string; contactId: string }) {
  const { run, pending } = useRun();
  const ref = React.useRef<HTMLFormElement>(null);
  const [kind, setKind] = React.useState('pan');
  return (
    <form
      ref={ref}
      className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set('bookingId', bookingId);
        fd.set('contactId', contactId);
        run(() => uploadKyc(fd), 'Document uploaded', () => ref.current?.reset());
      }}
      data-testid="kyc-upload"
    >
      <NativeSelect name="kind" aria-label="Document" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="pan">PAN</option>
        <option value="aadhaar">Aadhaar</option>
        <option value="address_proof">Address proof</option>
        <option value="electricity_bill">Electricity bill</option>
        <option value="photo">Photo</option>
      </NativeSelect>
      <Input name="number" aria-label="Document number" placeholder={kind === 'pan' ? 'ABCDE1234F' : kind === 'aadhaar' ? '12 digits' : 'Number (optional)'} autoComplete="off" />
      <Input name="file" type="file" aria-label="File" accept="image/jpeg,image/png,image/webp,application/pdf" required />
      <Button size="sm" type="submit" variant="secondary" disabled={pending}>Upload</Button>
    </form>
  );
}

function ApproveBox({ id }: { id: string }) {
  const { run, pending } = useRun();
  const [note, setNote] = React.useState('');
  return (
    <div className="mt-3 grid gap-2">
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (needed to reject)" aria-label="Approval note" />
      <div className="flex gap-2">
        <Button size="sm" disabled={pending} onClick={() => run(() => decideApproval({ id, decision: 'approve', note: note || null }), (d) => (d.status === 'approved' ? 'Approved. Booking form sent for signature.' : 'Step approved'))} data-testid="approve">Approve</Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => (note.trim() ? run(() => decideApproval({ id, decision: 'reject', note }), 'Rejected and sent back') : toast.error('Add a note saying why'))}>Reject</Button>
      </div>
    </div>
  );
}

function PaymentForm({ bookingId, demands }: { bookingId: string; demands: { id: string; label: string; owed: number }[] }) {
  const { run, pending } = useRun();
  const [demandId, setDemandId] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [mode, setMode] = React.useState<'upi' | 'neft' | 'rtgs' | 'imps' | 'cheque' | 'cash' | 'card'>('neft');
  const [reference, setReference] = React.useState('');
  const [on, setOn] = React.useState(todayIst());
  return (
    <form
      className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-3 lg:grid-cols-6"
      data-testid="payment-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => recordPayment({ bookingId, demandId: demandId || null, amountPaise: rupeesToPaise(amount), mode, reference: reference || null, receivedOn: on }),
          (d) => (d.receiptCode ? `Recorded. Receipt ${d.receiptCode}` : 'Recorded. Mark it cleared when the cheque clears.'),
          () => {
            setAmount('');
            setReference('');
          },
        );
      }}
    >
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor="pay-against">Against</Label>
        <NativeSelect id="pay-against" value={demandId} onChange={(e) => {
          setDemandId(e.target.value);
          const d = demands.find((x) => x.id === e.target.value);
          if (d) setAmount(String(Math.max(0, d.owed) / 100));
        }}>
          <option value="">Booking amount</option>
          {demands.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </NativeSelect>
      </div>
      <div className="grid gap-1">
        <Label htmlFor="pay-amount">Amount (₹)</Label>
        <Input id="pay-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="pay-mode">Mode</Label>
        <NativeSelect id="pay-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          {(['neft', 'rtgs', 'imps', 'upi', 'cheque', 'card', 'cash'] as const).map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
        </NativeSelect>
      </div>
      <div className="grid gap-1">
        <Label htmlFor="pay-ref">Reference</Label>
        <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR or cheque no." />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="pay-on">Received on</Label>
        <Input id="pay-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} required />
      </div>
      <div className="sm:col-span-3 lg:col-span-6">
        <Button size="sm" type="submit" disabled={pending} data-testid="record-payment">Record payment</Button>
      </div>
    </form>
  );
}

function CancelBox({ id, confirmed }: { id: string; confirmed: boolean }) {
  const { run, pending } = useRun();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  if (!open) {
    return (
      <div>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Cancel booking</Button>
      </div>
    );
  }
  return (
    <div className="grid gap-2 rounded-lg border border-danger/40 p-4">
      <p className="text-ui">{confirmed ? 'The unit goes back on sale and open demands and unpaid commissions are cancelled. Refunds are recorded separately.' : 'The unit stays available and the approval chain is closed.'}</p>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Cancel reason" />
      <div className="flex gap-2">
        <Button size="sm" variant="danger" disabled={pending || reason.trim().length < 3} onClick={() => run(() => cancelBooking({ id, reason }), 'Booking cancelled')}>Cancel booking</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
      </div>
    </div>
  );
}
