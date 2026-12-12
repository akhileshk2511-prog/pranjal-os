'use client';
// Price lists and payment plans per project. Edits the main rates of a scheme; full PLC and charge lists show read only.
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatINR, formatPerSqft } from '@/lib/format';
import { rupeesToPaise, Section, StatusBadge, statusLabel, useRun } from '@/modules/bookings/components/bits';
import type { PricingProject } from '@/modules/payments/queries';
import { saveScheme, setPlanActive } from '../actions';

const TRIGGER: Record<string, string> = {
  on_booking: 'On booking',
  on_agreement: 'On agreement',
  days_after_booking: 'Days after booking',
  construction_milestone: 'Construction milestone',
  on_possession: 'On possession',
};

export function PricingView({ projects, canEdit }: { projects: PricingProject[]; canEdit: boolean }) {
  return (
    <div className="grid gap-6">
      {projects.map((p) => (
        <div key={p.id} className="grid gap-3">
          <h2 className="font-display text-h3 font-semibold">{p.name}</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {p.schemes.length === 0 ? <Section title="Price list"><p className="text-fg-muted">No price list yet.</p></Section> : null}
            {p.schemes.map((s) => (
              <SchemeCard key={s.id} projectId={p.id} s={s} canEdit={canEdit} />
            ))}
            <Section title="Payment plans">
              <ul className="grid gap-3">
                {p.plans.map((pl) => (
                  <li key={pl.id} className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{pl.name} <span className="text-small text-fg-muted">{statusLabel(pl.kind)}</span></span>
                      {canEdit ? <PlanToggle id={pl.id} active={pl.isActive} /> : <StatusBadge status={pl.isActive ? 'approved' : 'cancelled'} />}
                    </div>
                    <ol className="mt-2 grid gap-0.5 text-ui">
                      {pl.stages.map((st) => (
                        <li key={st.sequence} className="flex justify-between gap-2">
                          <span>{st.sequence}. {st.name}</span>
                          <span className="text-fg-muted">{st.percent}%, {TRIGGER[st.trigger] ?? st.trigger}{st.daysOffset ? ` (${st.daysOffset} days)` : ''}{st.milestone ? ` (${st.milestone})` : ''}</span>
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ul>
            </Section>
            <Section title="Construction milestones and bank accounts">
              <ul className="mb-3 grid gap-0.5 text-ui">
                {p.milestones.map((m) => (
                  <li key={m.id} className="flex justify-between gap-2"><span>{m.name}</span><span className={m.achieved ? 'text-success-text' : 'text-fg-muted'}>{m.achieved ? 'Done' : m.plannedDate ? `Planned ${m.plannedDate}` : 'Planned'}</span></li>
                ))}
              </ul>
              <ul className="grid gap-0.5 text-ui">
                {p.banks.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2"><span>{b.label}</span><span className="text-fg-muted">{b.bankName} {b.accountNumberMasked}</span></li>
                ))}
              </ul>
            </Section>
          </div>
        </div>
      ))}
    </div>
  );
}

function SchemeCard({ projectId, s, canEdit }: { projectId: string; s: PricingProject['schemes'][number]; canEdit: boolean }) {
  const { run, pending } = useRun();
  const fr = s.floorRiseRules[0];
  const [rate, setRate] = React.useState(String(s.baseRatePaisePerSqft / 100));
  const [parking, setParking] = React.useState(String((s.parkingPaise ?? 0) / 100));
  const [frFrom, setFrFrom] = React.useState(String(fr?.fromFloor ?? 5));
  const [frRate, setFrRate] = React.useState(String((fr?.paisePerSqftPerFloor ?? 0) / 100));
  return (
    <Section title={`Price list: ${s.name}`} actions={<StatusBadge status={s.isActive ? 'approved' : 'cancelled'} />}>
      <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1 text-ui">
        <dt className="text-fg-muted">Base rate (carpet)</dt>
        <dd>{formatPerSqft(s.baseRatePaisePerSqft)}</dd>
        <dt className="text-fg-muted">Floor rise</dt>
        <dd>{s.floorRiseRules.map((r) => `${formatINR(r.paisePerSqftPerFloor)}/sq ft per floor from floor ${r.fromFloor}`).join('; ') || 'None'}</dd>
        <dt className="text-fg-muted">Car parking</dt>
        <dd>{s.parkingPaise ? formatINR(s.parkingPaise) : 'Included'}</dd>
        <dt className="text-fg-muted">PLC</dt>
        <dd>{s.plcRules.map((r) => `${r.label}: ${r.paisePerSqft ? `${formatINR(r.paisePerSqft)}/sq ft` : formatINR(r.fixedPaise ?? 0)}`).join('; ') || 'None'}</dd>
        <dt className="text-fg-muted">Other charges</dt>
        <dd>{s.otherCharges.map((c) => `${c.label} ${c.fixedPaise ? formatINR(c.fixedPaise) : `${c.percent ?? 0}%`}${c.gstPercent ? ` + ${c.gstPercent}% GST` : ''}`).join('; ') || 'None'}</dd>
      </dl>
      {canEdit ? (
        <form
          className="grid gap-2 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () =>
                saveScheme({
                  id: s.id,
                  projectId,
                  name: s.name,
                  baseRatePaisePerSqft: rupeesToPaise(rate),
                  parkingPaise: rupeesToPaise(parking) || null,
                  floorRiseRules: rupeesToPaise(frRate) > 0 ? [{ fromFloor: Number(frFrom) || 0, paisePerSqftPerFloor: rupeesToPaise(frRate) }] : [],
                  plcRules: s.plcRules,
                  otherCharges: s.otherCharges,
                  isActive: s.isActive,
                }),
              'Price list saved. New cost sheets use it.',
            );
          }}
        >
          <div className="grid gap-1"><Label htmlFor={`r-${s.id}`}>Base ₹/sq ft</Label><Input id={`r-${s.id}`} inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor={`p-${s.id}`}>Parking ₹</Label><Input id={`p-${s.id}`} inputMode="numeric" value={parking} onChange={(e) => setParking(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor={`ff-${s.id}`}>Floor rise from</Label><Input id={`ff-${s.id}`} inputMode="numeric" value={frFrom} onChange={(e) => setFrFrom(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor={`fr-${s.id}`}>₹/sq ft per floor</Label><Input id={`fr-${s.id}`} inputMode="numeric" value={frRate} onChange={(e) => setFrRate(e.target.value)} /></div>
          <div className="sm:col-span-4"><Button size="sm" type="submit" disabled={pending}>Save price list</Button></div>
        </form>
      ) : null}
    </Section>
  );
}

function PlanToggle({ id, active }: { id: string; active: boolean }) {
  const { run, pending } = useRun();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setPlanActive({ id, isActive: !active }), active ? 'Plan paused' : 'Plan offered again')}>
      {active ? 'Pause' : 'Offer again'}
    </Button>
  );
}
