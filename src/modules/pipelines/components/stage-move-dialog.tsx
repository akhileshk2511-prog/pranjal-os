'use client';
// Collects what a stage needs before a lead can enter it: missing required fields and, for Lost, a reason.
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { parseINR } from '@/lib/format';
import { Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { REQUIRED_FIELDS, type RequiredFieldKey } from '../fields';
import type { StageFieldsPatch } from '../schema';
import type { LostReasonDTO } from '../types';

export interface StageMoveRequest {
  leadName: string;
  stageName: string;
  intent: string;
  missing: RequiredFieldKey[];
  needsLostReason: boolean;
  dealType?: string;
}

export interface StageMoveAnswer {
  fields: StageFieldsPatch;
  lostReasonId?: string;
  note?: string;
}

const FINANCING = [
  ['home_loan', 'Home loan'],
  ['cash', 'Own funds'],
  ['mixed', 'Loan and own funds'],
  ['undecided', 'Not decided yet'],
] as const;
const POSSESSION = [
  ['immediate', 'Immediate'],
  ['within_3m', 'Within 3 months'],
  ['within_6m', 'Within 6 months'],
  ['within_1y', 'Within a year'],
  ['beyond_1y', 'More than a year'],
  ['flexible', 'Flexible'],
] as const;

export function StageMoveDialog({
  request,
  lostReasons,
  microMarkets,
  owners,
  onSubmit,
  onCancel,
}: {
  request: StageMoveRequest | null;
  lostReasons: LostReasonDTO[];
  microMarkets: { id: string; name: string }[];
  owners: { id: string; name: string }[];
  onSubmit: (a: StageMoveAnswer) => void;
  onCancel: () => void;
}) {
  const [v, setV] = React.useState<Record<string, string | string[]>>({});
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  // Reset the form whenever a new request opens (state adjusted during render, not in an effect).
  const [seen, setSeen] = React.useState(request);
  if (seen !== request) {
    setSeen(request);
    setV({});
    setErrors({});
  }
  if (!request) return null;
  const rental = request.intent === 'rent' || request.intent === 'lease';
  const reasons = lostReasons.filter((r) => r.isActive && (r.dealTypes.length === 0 || !request.dealType || r.dealTypes.includes(request.dealType)));
  const s = (k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const err: Record<string, string[]> = {};
    const fields: StageFieldsPatch = {};
    for (const key of request.missing) {
      const def = REQUIRED_FIELDS[key];
      if (def.input === 'money') {
        const p = parseINR(s(key));
        if (!p) {
          err[key] = ['Enter an amount like 85K, 1.2 Cr or 50,00,000'];
          continue;
        }
        if (key === 'budget') Object.assign(fields, rental ? { rentMaxPaise: p } : { budgetMaxPaise: p });
        if (key === 'token_amount') fields.tokenAmountPaise = p;
        if (key === 'deal_value') fields.dealValuePaise = p;
      } else if (def.input === 'micro_markets') {
        const ids = (v[key] as string[] | undefined) ?? [];
        if (!ids.length) err[key] = ['Pick at least one locality'];
        else fields.microMarketIds = ids;
      } else if (def.input === 'bhk') {
        const n = Number(s(key));
        if (!n || n <= 0 || n > 20) err[key] = ['Enter BHK, for example 2'];
        else Object.assign(fields, { bhkMin: n, bhkMax: n });
      } else if (def.input === 'datetime') {
        if (!s(key)) err[key] = ['Pick a date and time'];
        else fields.nextFollowUpAt = new Date(s(key)).toISOString();
      } else if (def.input === 'date') {
        if (rental) {
          if (!s(key)) err[key] = ['Pick a move-in date'];
          else fields.moveInBy = s(key);
        } else if (!s(key)) err[key] = ['Pick a possession timeline'];
        else fields.possession = s(key) as StageFieldsPatch['possession'];
      } else if (def.input === 'financing') {
        if (!s(key)) err[key] = ['Pick one'];
        else fields.financing = s(key) as StageFieldsPatch['financing'];
      } else if (def.input === 'user') {
        if (!s(key)) err[key] = ['Pick an owner'];
        else fields.ownerUserId = s(key);
      }
    }
    if (request.needsLostReason && !s('lostReasonId')) err.lostReasonId = ['Pick a reason'];
    setErrors(err);
    if (Object.keys(err).length) return;
    onSubmit({ fields, ...(request.needsLostReason ? { lostReasonId: s('lostReasonId') } : {}), ...(s('note') ? { note: s('note') } : {}) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent data-testid="stage-move-dialog" className="max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {request.needsLostReason ? `Mark ${request.leadName} as lost` : `Move ${request.leadName} to ${request.stageName}`}
            </DialogTitle>
            <DialogDescription>
              {request.needsLostReason ? 'A reason keeps the lost-reasons report honest.' : `${request.stageName} needs a few details first.`}
            </DialogDescription>
          </DialogHeader>
          {request.missing.map((key) => {
            const def = REQUIRED_FIELDS[key];
            const id = `smd-${key}`;
            const label = key === 'budget' ? (rental ? 'Maximum rent per month' : 'Maximum budget') : key === 'move_in_or_possession' ? (rental ? 'Move-in by' : 'Possession') : def.label;
            if (def.input === 'micro_markets') {
              const sel = (v[key] as string[] | undefined) ?? [];
              return (
                <Field key={key} id={id} label={label} error={errors[key]}>
                  <div id={id} className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-sm border border-border p-2">
                    {microMarkets.map((m) => {
                      const on = sel.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setV((x) => ({ ...x, [key]: on ? sel.filter((i) => i !== m.id) : [...sel, m.id] }))}
                          className={`rounded-full border px-2.5 py-1 text-caption ${on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-border'}`}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              );
            }
            if (def.input === 'financing' || (def.input === 'date' && !rental) || def.input === 'user') {
              const opts = def.input === 'financing' ? FINANCING : def.input === 'user' ? owners.map((o) => [o.id, o.name] as const) : POSSESSION;
              return (
                <Field key={key} id={id} label={label} error={errors[key]}>
                  <NativeSelect id={id} value={s(key)} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))}>
                    <option value="">Choose</option>
                    {opts.map(([val, l]) => (
                      <option key={val} value={val}>{l}</option>
                    ))}
                  </NativeSelect>
                </Field>
              );
            }
            const type = def.input === 'datetime' ? 'datetime-local' : def.input === 'date' ? 'date' : def.input === 'bhk' ? 'number' : 'text';
            return (
              <Field key={key} id={id} label={label} error={errors[key]} hint={def.input === 'money' ? 'For example 85K, 1.2 Cr or 50,00,000' : undefined}>
                <Input
                  id={id}
                  type={type}
                  inputMode={def.input === 'money' || def.input === 'bhk' ? 'decimal' : undefined}
                  value={s(key)}
                  onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))}
                  aria-invalid={!!errors[key]}
                />
              </Field>
            );
          })}
          {request.needsLostReason ? (
            <Field id="smd-reason" label="Reason" error={errors.lostReasonId}>
              <NativeSelect id="smd-reason" value={s('lostReasonId')} onChange={(e) => setV((x) => ({ ...x, lostReasonId: e.target.value }))} data-testid="lost-reason-select">
                <option value="">Choose a reason</option>
                {reasons.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          <Field id="smd-note" label="Note (optional)">
            <Textarea id="smd-note" rows={2} value={s('note')} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
            <Button type="submit" data-testid="stage-move-confirm">{request.needsLostReason ? 'Mark lost' : 'Move'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export { StageMoveDialog as LostReasonDialog };
