'use client';
// New booking: pick the unit, plan and applicant; the cost sheet updates live as discount and buyer change.
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatINR } from '@/lib/format';
import type { CostSheet } from '@/modules/cost-sheets/engine';
import { createBooking, findApplicants, quoteUnit } from '../actions';
import type { NewBookingOptions } from '../queries';
import { NativeSelect, rupeesToPaise, Section } from './bits';

type Applicant = { leadId: string | null; contactId: string; label: string };
type Buyer = 'man' | 'woman' | 'women_jointly' | 'joint_with_man';

export function NewBookingForm({ options, initial }: { options: NewBookingOptions; initial: { projectId?: string; unitId?: string; applicant?: Applicant } }) {
  const router = useRouter();
  const [projectId, setProjectId] = React.useState(initial.projectId ?? options.projects.find((p) => p.units.length)?.id ?? '');
  const project = options.projects.find((p) => p.id === projectId);
  const [pickedUnit, setUnitId] = React.useState(initial.unitId ?? '');
  const [pickedPlan, setPlanId] = React.useState(project?.plans[0]?.id ?? '');
  // Switching project drops a unit or plan that belongs to another project.
  const unitId = project?.units.some((u) => u.id === pickedUnit) ? pickedUnit : '';
  const planId = project?.plans.some((p) => p.id === pickedPlan) ? pickedPlan : (project?.plans[0]?.id ?? '');
  const [applicant, setApplicant] = React.useState<Applicant | null>(initial.applicant ?? null);
  const [coApplicant, setCoApplicant] = React.useState<Applicant | null>(null);
  const [partnerId, setPartnerId] = React.useState('');
  const [buyer, setBuyer] = React.useState<Buyer>('man');
  const [discount, setDiscount] = React.useState('0');
  const [bookingAmount, setBookingAmount] = React.useState('5,00,000');
  const [quote, setQuote] = React.useState<{ sheet: CostSheet; unitLabel: string; banks: Record<string, string> } | null>(null);
  const [quoteMsg, setQuoteMsg] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  const discountPaise = rupeesToPaise(discount);
  React.useEffect(() => {
    if (!unitId) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await quoteUnit({ unitId, discountPaise, buyer });
      if (!live) return;
      if (!r.ok) setQuoteMsg(r.error);
      else if (!r.data) setQuoteMsg('This project has no active price list yet.');
      else {
        setQuote(r.data);
        setQuoteMsg(null);
      }
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [unitId, discountPaise, buyer]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!unitId || !planId || !applicant) {
      toast.error('Pick the unit, payment plan and applicant');
      return;
    }
    start(async () => {
      const r = await createBooking({
        unitId,
        leadId: applicant.leadId,
        primaryContactId: applicant.contactId,
        coApplicantIds: coApplicant ? [coApplicant.contactId] : [],
        channelPartnerId: partnerId || null,
        paymentPlanId: planId,
        discountPaise,
        bookingAmountPaise: rupeesToPaise(bookingAmount),
        buyer,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Booking ${r.data.code} created. Next: KYC.`);
      router.push(`/app/bookings/${r.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Section title="Unit and buyer">
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="bk-project">Project</Label>
            <NativeSelect id="bk-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {options.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.hasScheme ? '' : ' (no price list)'}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bk-unit">Unit</Label>
            <NativeSelect id="bk-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)} data-testid="bk-unit">
              <option value="">Pick an available unit</option>
              {project?.units.map((u) => (
                <option key={u.id} value={u.id}>{u.label}{u.status === 'hold' ? ' (on hold)' : ''}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bk-plan">Payment plan</Label>
            <NativeSelect id="bk-plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              {project?.plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </NativeSelect>
          </div>
          <ApplicantPicker id="bk-applicant" label="Primary applicant" value={applicant} onChange={setApplicant} />
          <ApplicantPicker id="bk-co" label="Co-applicant (optional)" value={coApplicant} onChange={setCoApplicant} />
          <div className="grid gap-1.5">
            <Label htmlFor="bk-buyer">Stamp duty profile</Label>
            <NativeSelect id="bk-buyer" value={buyer} onChange={(e) => setBuyer(e.target.value as Buyer)}>
              <option value="man">Man, or joint with a man</option>
              <option value="woman">Woman buying alone (1% concession)</option>
              <option value="women_jointly">Women buying jointly (1% concession)</option>
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bk-partner">Channel partner</Label>
            <NativeSelect id="bk-partner" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
              <option value="">None (direct)</option>
              {options.partners.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="bk-discount">Discount (₹)</Label>
              <Input id="bk-discount" inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bk-amount">Booking amount (₹)</Label>
              <Input id="bk-amount" inputMode="numeric" value={bookingAmount} onChange={(e) => setBookingAmount(e.target.value)} />
            </div>
          </div>
          <Button type="submit" disabled={pending || !quote || !applicant} data-testid="bk-create">
            {pending ? 'Creating' : 'Create booking'}
          </Button>
        </div>
      </Section>
      <Section title={quote ? `Cost sheet: ${quote.unitLabel}` : 'Cost sheet'} testId="bk-cost-sheet">
        {!unitId ? (
          <p className="text-fg-muted">Pick a unit to see its cost sheet.</p>
        ) : quoteMsg ? (
          <p className="text-fg-muted">{quoteMsg}</p>
        ) : quote ? (
          <CostSheetTable sheet={quote.sheet} banks={quote.banks} />
        ) : (
          <p className="text-fg-muted">Working out the price</p>
        )}
      </Section>
    </form>
  );
}

export function CostSheetTable({ sheet, banks }: { sheet: CostSheet; banks: Record<string, string> }) {
  return (
    <div className="grid gap-3">
      <table className="w-full text-ui">
        <thead>
          <tr className="border-b border-border text-left text-fg-muted">
            <th className="py-1.5 font-medium">Item</th>
            <th className="py-1.5 text-right font-medium">Amount</th>
            <th className="py-1.5 text-right font-medium">GST</th>
          </tr>
        </thead>
        <tbody>
          {sheet.lines.map((l) => (
            <tr key={l.key} className="border-b border-border/60">
              <td className="py-1.5">{l.label}</td>
              <td className="py-1.5 text-right tabular-nums">{formatINR(l.amountPaise)}</td>
              <td className="py-1.5 text-right tabular-nums">{l.gstPaise ? formatINR(l.gstPaise) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-ui">
        <dt className="text-fg-muted">Agreement value</dt>
        <dd className="text-right font-medium tabular-nums" data-testid="bk-av">{formatINR(sheet.agreementValuePaise)}</dd>
        <dt className="text-fg-muted">GST ({sheet.gstPercent}% on agreement value)</dt>
        <dd className="text-right tabular-nums">{formatINR(sheet.gstPaise)}</dd>
        <dt className="text-fg-muted">Stamp duty and registration</dt>
        <dd className="text-right tabular-nums">{formatINR(sheet.governmentPaise)}</dd>
        <dt className="font-semibold">All inclusive</dt>
        <dd className="text-right font-semibold tabular-nums" data-testid="bk-total">{formatINR(sheet.totalPaise)}</dd>
      </dl>
      <div>
        <h3 className="mb-1 text-ui font-medium">Pay into</h3>
        <ul className="grid gap-1 text-ui">
          {sheet.bankSplit.map((b, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span className="text-fg-muted">{b.bankAccountId ? (banks[b.bankAccountId] ?? b.purpose) : 'Account to be advised'}</span>
              <span className="tabular-nums">{formatINR(b.amountPaise)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-small text-fg-muted">Stamp duty, registration and GST are estimates at current rates. Final figures follow the registered agreement.</p>
    </div>
  );
}

function ApplicantPicker({ id, label, value, onChange }: { id: string; label: string; value: Applicant | null; onChange: (a: Applicant | null) => void }) {
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<Applicant[]>([]);
  React.useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const r = await findApplicants(q);
      if (live) setHits(r);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  if (value) {
    return (
      <div className="grid gap-1.5">
        <Label>{label}</Label>
        <div className="flex items-center justify-between rounded-sm border border-border px-3 py-1.5 text-ui" data-testid={`${id}-picked`}>
          <span>{value.label}</span>
          <button type="button" className="text-primary hover:underline" onClick={() => onChange(null)}>Change</button>
        </div>
      </div>
    );
  }
  return (
    <div className="relative grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Lead code, name or phone" autoComplete="off" />
      {q.trim().length >= 2 && hits.length > 0 && (
        <ul className="absolute top-full z-10 mt-1 w-full rounded-md border border-border bg-surface shadow-md" role="listbox" aria-label={`${label} matches`}>
          {hits.map((h) => (
            <li key={`${h.contactId}-${h.leadId ?? ''}`}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="w-full px-3 py-2 text-left text-ui hover:bg-neutral-50"
                onClick={() => {
                  onChange(h);
                  setQ('');
                }}
              >
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
