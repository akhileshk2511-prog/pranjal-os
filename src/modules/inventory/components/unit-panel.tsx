'use client';
// Side panel for one unit: facts, live hold countdown, hold for a lead, extend, release, manual status moves.
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatArea } from '@/lib/format';
import type { GridUnitDTO } from '@/modules/projects/types';
import { extendHold, fetchUnit, holdUnit, releaseUnitHold, searchHoldLeads, setUnitStatus, type LeadOption } from '../actions';
import type { UnitChange, UnitDetail } from '../core';
import { effectiveStatus, HOLD_CHOICES_MIN, HOLD_DEFAULT_MIN, holdLabel, manualMoves, UNIT_STATUS_LABEL, type UnitStatus } from '../service';
import { Countdown, serverNow } from './countdown';

const FACING_LABEL: Record<string, string> = {
  north: 'North', south: 'South', east: 'East', west: 'West', north_east: 'North east', north_west: 'North west', south_east: 'South east', south_west: 'South west',
};

export function UnitPanel({
  unit,
  onClose,
  onChanged,
  meId,
  canHold,
  canManage,
  holdMaxMin,
  viewers,
}: {
  unit: GridUnitDTO | null;
  onClose: () => void;
  onChanged: (c: UnitChange) => void;
  meId: string;
  canHold: boolean;
  canManage: boolean;
  holdMaxMin: number;
  viewers?: string[];
  onRefresh?: () => void;
}) {
  const [loaded, setDetail] = React.useState<UnitDetail | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [minutes, setMinutes] = React.useState(HOLD_DEFAULT_MIN);
  const [q, setQ] = React.useState('');
  const [options, setOptions] = React.useState<LeadOption[]>([]);
  const [lead, setLead] = React.useState<LeadOption | null>(null);
  const unitId = unit?.id ?? null;
  const version = unit?.version ?? 0;

  React.useEffect(() => {
    let live = true;
    if (!unitId) return;
    void fetchUnit(unitId).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [unitId, version]);

  React.useEffect(() => {
    if (!unitId || !canHold) return;
    const t = setTimeout(() => void searchHoldLeads(q).then(setOptions), 150);
    return () => clearTimeout(t);
  }, [q, unitId, canHold]);
  const detail = loaded && loaded.id === unitId ? loaded : null;

  const run = async (fn: () => Promise<{ ok: true; data: UnitChange } | { ok: false; error: string }>, done: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    onChanged(r.data);
    toast.success(done);
  };

  const status: UnitStatus | null = unit ? effectiveStatus(unit, serverNow()) : null;
  const mine = unit?.holdByUserId === meId;
  const choices = HOLD_CHOICES_MIN.filter((m) => m <= holdMaxMin);

  return (
    <Sheet open={!!unit} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md" data-testid="unit-panel">
        {unit && status && (
          <>
            <SheetHeader>
              <SheetTitle>
                Unit {unit.unitNumber}
                {detail ? <span className="font-normal text-fg-muted">, {detail.towerName}</span> : null}
              </SheetTitle>
              <SheetDescription>
                <Badge variant={status === 'available' ? 'success' : status === 'hold' ? 'warning' : status === 'booked' ? 'info' : status === 'blocked' ? 'danger' : 'neutral'} data-testid="unit-status">
                  {UNIT_STATUS_LABEL[status]}
                </Badge>
                {viewers?.length ? <span className="ml-2 text-caption">{viewers.join(', ')} also looking</span> : null}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 px-4 pb-6">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-ui">
                <Fact k="Floor" v={String(unit.floorNumber)} />
                <Fact k="Type" v={unit.unitType ?? (unit.bhk ? `${unit.bhk} BHK` : 'Not set')} />
                <Fact k="Carpet" v={unit.carpetSqft ? formatArea(unit.carpetSqft) : 'Not set'} />
                <Fact k="Built up" v={detail?.builtUpSqft ? formatArea(detail.builtUpSqft) : 'Not set'} />
                <Fact k="Facing" v={unit.facing ? (FACING_LABEL[unit.facing] ?? unit.facing) : 'Not set'} />
                <Fact k="View" v={detail?.view ?? 'Not set'} />
              </dl>

              {status === 'hold' && unit.holdExpiresAt && (
                <section className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-ui" data-testid="hold-box">
                  <p>
                    Held by <strong>{mine ? 'you' : (unit.holdByName ?? 'a colleague')}</strong>
                    {detail?.holdLeadCode ? (
                      <>
                        {' '}for <Link className="underline" href={`/app/leads/${detail.holdLeadCode}`}>{detail.holdLeadName ?? detail.holdLeadCode}</Link>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-1 text-h3 font-semibold tabular-nums" aria-live="polite">
                    <Countdown until={unit.holdExpiresAt} /> <span className="text-caption font-normal text-fg-muted">left, then it goes back on sale</span>
                  </p>
                  {(mine || canManage) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => extendHold({ unitId: unit.id, minutes: 30 }), 'Hold extended by 30 min')}>
                        Add 30 min
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => extendHold({ unitId: unit.id, minutes: 24 * 60 }), 'Hold extended by 1 day')}>
                        Add 1 day
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => releaseUnitHold({ unitId: unit.id }), 'Hold released')} data-testid="release-hold">
                        Release
                      </Button>
                    </div>
                  )}
                </section>
              )}

              {status === 'available' && canHold && (
                <section className="flex flex-col gap-3" aria-labelledby="hold-title">
                  <h3 id="hold-title" className="text-ui font-semibold">Hold this unit</h3>
                  <label className="flex flex-col gap-1 text-caption text-fg-muted">
                    For which lead
                    <Input value={lead ? `${lead.code}, ${lead.name}` : q} onChange={(e) => { setLead(null); setQ(e.target.value); }} placeholder="Search by name or L- code" data-testid="hold-lead-search" />
                  </label>
                  {!lead && options.length > 0 && (
                    <ul className="max-h-40 overflow-y-auto rounded-md border border-border text-ui" role="listbox" aria-label="Leads">
                      {options.map((o) => (
                        <li key={o.id}>
                          <button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left hover:bg-neutral-50" onClick={() => setLead(o)}>
                            <span className="font-medium">{o.name}</span> <span className="text-fg-muted">{o.code}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Hold for">
                    {choices.map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={minutes === m} onClick={() => setMinutes(m)} className={`rounded-full border px-3 py-1 text-caption ${minutes === m ? 'border-primary bg-brand-50 text-brand-800' : 'border-border text-fg-muted'}`}>
                        {holdLabel(m)}
                      </button>
                    ))}
                  </div>
                  <Button disabled={busy} onClick={() => run(() => holdUnit({ unitId: unit.id, leadId: lead?.id ?? null, minutes, expectVersion: unit.version }), `Unit ${unit.unitNumber} held for ${holdLabel(minutes)}`)} data-testid="hold-unit">
                    {busy ? 'Holding' : `Hold for ${holdLabel(minutes)}`}
                  </Button>
                  <p className="text-caption text-fg-muted">The hold ends on its own when the timer runs out, and the unit goes back on sale for everyone.</p>
                </section>
              )}

              {canManage && manualMoves(status).length > 0 && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-ui font-semibold">Inventory status</h3>
                  <div className="flex flex-wrap gap-2">
                    {manualMoves(status).map((s) => (
                      <Button key={s} size="sm" variant="secondary" disabled={busy} onClick={() => run(() => setUnitStatus({ unitId: unit.id, status: s as 'available' | 'blocked' | 'not_released' }), `Marked ${UNIT_STATUS_LABEL[s].toLowerCase()}`)}>
                        Mark {UNIT_STATUS_LABEL[s].toLowerCase()}
                      </Button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-caption text-fg-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
