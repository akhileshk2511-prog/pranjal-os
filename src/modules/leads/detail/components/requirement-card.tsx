'use client';
// Requirement card: every field edits inline and autosaves (debounced, optimistic) with an Undo toast.
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatINRCompact, parseINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { updateRequirement } from '../actions';
import type { RequirementPatch } from '../schema';
import type { LeadRecord, Requirement } from '../types';
import { patchLead } from './use-lead';

const INTENTS = [['buy', 'Buy'], ['rent', 'Rent'], ['lease', 'Lease'], ['invest', 'Invest'], ['sell', 'Sell'], ['let_out', 'Let out']] as const;
const SEGMENTS = [['residential', 'Residential'], ['commercial', 'Commercial']] as const;
const POSSESSION = [['immediate', 'Immediate'], ['within_3m', 'Within 3 months'], ['within_6m', 'Within 6 months'], ['within_1y', 'Within a year'], ['beyond_1y', 'Beyond a year'], ['flexible', 'Flexible']] as const;
const FINANCING = [['home_loan', 'Home loan'], ['cash', 'Own funds'], ['mixed', 'Mixed'], ['undecided', 'Undecided']] as const;
const PURPOSE = [['self_use', 'Self use'], ['investment', 'Investment'], ['both', 'Both']] as const;
const TENANT = [['family', 'Family'], ['company_lease', 'Company lease'], ['working_professionals', 'Working professionals'], ['students', 'Students'], ['any', 'Any']] as const;
const TYPES_RES = [['apartment', 'Apartment'], ['villa', 'Villa'], ['row_house', 'Row house'], ['penthouse', 'Penthouse'], ['studio', 'Studio'], ['pg_coliving', 'PG / co-living'], ['land', 'Land']] as const;
const TYPES_COM = [['office', 'Office'], ['shop', 'Shop'], ['showroom', 'Showroom'], ['warehouse', 'Warehouse'], ['land', 'Land'], ['building', 'Building']] as const;
const FURNISHING_RES = [['unfurnished', 'Unfurnished'], ['semi_furnished', 'Semi furnished'], ['fully_furnished', 'Fully furnished']] as const;
const FURNISHING_COM = [['bare_shell', 'Bare shell'], ['warm_shell', 'Warm shell'], ['plug_and_play', 'Plug and play'], ['fully_furnished', 'Fully furnished']] as const;

const LABELS: Partial<Record<keyof Requirement, string>> = {
  intent: 'Looking to', segment: 'Segment', propertyTypes: 'Property types', bhkMin: 'BHK', bhkMax: 'BHK', budgetMinPaise: 'Budget',
  budgetMaxPaise: 'Budget', rentMaxPaise: 'Rent', depositMaxPaise: 'Deposit', microMarketIds: 'Localities', carpetMinSqft: 'Carpet',
  carpetMaxSqft: 'Carpet', possession: 'Possession', moveInBy: 'Move in by', furnishing: 'Furnishing', financing: 'Financing',
  purpose: 'Purpose', tenantProfile: 'Tenant profile', localityNotes: 'Notes', isNri: 'NRI', parkingRequired: 'Parking',
};

type Status = 'idle' | 'saving' | 'saved' | 'error';

/** Debounced, merged, optimistic requirement saver with undo. */
export function useRequirementSaver(lead: LeadRecord) {
  const qc = useQueryClient();
  const pending = React.useRef<RequirementPatch>({});
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = React.useState<Status>('idle');
  const leadId = lead.id;

  const apply = React.useCallback(
    (patch: RequirementPatch) => patchLead(qc, leadId, (r) => ({ ...r, requirement: { ...r.requirement, ...(patch as Partial<Requirement>) } })),
    [qc, leadId],
  );

  const flush = React.useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return;
    setStatus('saving');
    const res = await updateRequirement({ leadId, patch });
    if (!res.ok) {
      setStatus('error');
      toast.error(res.error);
      void qc.invalidateQueries({ queryKey: ['lead', 'record', leadId] });
      return;
    }
    setStatus('saved');
    if (res.data.changed.length === 0) return;
    const previous = res.data.previous as RequirementPatch;
    const names = [...new Set(res.data.changed.map((k) => LABELS[k as keyof Requirement] ?? k))].join(', ');
    toast(`Requirement saved: ${names}`, {
      id: `req-${leadId}`,
      action: {
        label: 'Undo',
        onClick: () => {
          apply(previous);
          setStatus('saving');
          void updateRequirement({ leadId, patch: previous }).then((r) => {
            setStatus(r.ok ? 'saved' : 'error');
            if (!r.ok) toast.error(r.error);
          });
        },
      },
    });
  }, [leadId, qc, apply]);

  const save = React.useCallback(
    (patch: RequirementPatch, opts: { immediate?: boolean } = {}) => {
      apply(patch);
      pending.current = { ...pending.current, ...patch };
      setStatus('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), opts.immediate ? 0 : 700);
    },
    [apply, flush],
  );

  // Never lose an edit when the panel closes or the user navigates away.
  React.useEffect(() => () => void flush(), [flush]);
  return { save, status };
}

function Row({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="grid grid-cols-[96px_1fr] items-center gap-2 py-1">
      <label htmlFor={htmlFor} className="text-xs text-fg-muted">{label}</label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const fieldCls = 'h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-ui hover:border-neutral-200 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:hover:border-transparent';

function SelectField<T extends string>({ id, value, options, onChange, disabled, allowEmpty }: {
  id?: string; value: T | null; options: readonly (readonly [T, string])[]; onChange: (v: T | null) => void; disabled?: boolean; allowEmpty?: boolean;
}) {
  return (
    <select id={id} className={fieldCls} value={value ?? ''} disabled={disabled} onChange={(e) => onChange((e.target.value || null) as T | null)}>
      {(allowEmpty || value == null) && <option value="">Not set</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

/** Text input that commits on blur or Enter. */
function CommitInput({ value, parse, format, onCommit, disabled, placeholder, ariaLabel, testId, inputMode, type = 'text' }: {
  value: unknown; parse: (s: string) => { ok: true; v: unknown } | { ok: false }; format: (v: unknown) => string; onCommit: (v: unknown) => void;
  disabled?: boolean; placeholder?: string; ariaLabel: string; testId?: string; inputMode?: 'numeric' | 'decimal' | 'text'; type?: string;
}) {
  const [draft, setDraft] = React.useState(format(value));
  const [bad, setBad] = React.useState(false);
  const [seen, setSeen] = React.useState(value);
  if (JSON.stringify(seen) !== JSON.stringify(value)) {
    setSeen(value);
    setDraft(format(value));
  }
  const commit = () => {
    const r = parse(draft.trim());
    if (!r.ok) { setBad(true); return; }
    setBad(false);
    if (JSON.stringify(r.v) !== JSON.stringify(value ?? null)) onCommit(r.v);
    setDraft(format(r.v));
  };
  return (
    <input
      type={type}
      className={cn(fieldCls, 'tabular-nums', bad && 'border-danger')}
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={bad || undefined}
      data-testid={testId}
      inputMode={inputMode}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        if (e.key === 'Escape') { setDraft(format(value)); (e.target as HTMLInputElement).blur(); }
      }}
    />
  );
}

const moneyFmt = (v: unknown) => (typeof v === 'number' ? formatINRCompact(v) : '');
const moneyParse = (s: string) => (s === '' ? { ok: true as const, v: null } : (() => { const p = parseINR(s); return p == null ? { ok: false as const } : { ok: true as const, v: p }; })());
const numFmt = (v: unknown) => (typeof v === 'number' ? String(v) : '');
const numParse = (s: string) => (s === '' ? { ok: true as const, v: null } : Number.isFinite(Number(s)) && Number(s) >= 0 ? { ok: true as const, v: Number(s) } : { ok: false as const });
const textFmt = (v: unknown) => (typeof v === 'string' ? v : '');
const textParse = (s: string) => ({ ok: true as const, v: s === '' ? null : s });

function Chips<T extends string>({ value, options, onChange, disabled }: { value: T[]; options: readonly (readonly [T, string])[]; onChange: (v: T[]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1 px-1">
      {options.map(([v, l]) => {
        const on = value.includes(v);
        return (
          <button
            key={v}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])}
            className={cn('rounded-full border px-2 py-0.5 text-xs', on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50')}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

function MicroMarketPicker({ value, options, onChange, disabled }: { value: string[]; options: { id: string; name: string }[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const [q, setQ] = React.useState('');
  const names = new Map(options.map((o) => [o.id, o.name]));
  const shown = options.filter((o) => o.name.toLowerCase().includes(q.toLowerCase())).slice(0, 50);
  return (
    <div className="flex flex-wrap items-center gap-1 px-1">
      {value.map((id) => (
        <span key={id} className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">
          {names.get(id) ?? 'Unknown'}
          {!disabled && (
            <button type="button" aria-label={`Remove ${names.get(id) ?? 'locality'}`} onClick={() => onChange(value.filter((x) => x !== id))}>
              <X className="size-3" aria-hidden />
            </button>
          )}
        </span>
      ))}
      {!disabled && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-neutral-300 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-50">
              <Plus className="size-3" aria-hidden /> Add
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-2">
            <input autoFocus className="mb-2 h-8 w-full rounded-md border border-neutral-200 px-2 text-sm" placeholder="Search localities" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul className="max-h-60 overflow-auto">
              {shown.map((o) => {
                const on = value.includes(o.id);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-sm hover:bg-neutral-50"
                      onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
                    >
                      {o.name} {on && <Check className="size-3.5" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

export function requirementFieldId(leadId: string): string {
  return `req-${leadId}-first`;
}

export function RequirementCard({ lead }: { lead: LeadRecord }) {
  const r = lead.requirement;
  const { save, status } = useRequirementSaver(lead);
  const ro = !lead.canEdit;
  const isRent = r.intent === 'rent' || r.intent === 'lease' || r.intent === 'let_out';
  const com = r.segment === 'commercial';
  return (
    <section className="border-b border-neutral-100 px-4 py-3" data-testid="requirement-card">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-caption font-semibold uppercase tracking-wide text-fg-muted">Requirement</h3>
        <span className="text-xs text-fg-muted" data-testid="requirement-status" aria-live="polite">
          {status === 'saving' ? <span className="inline-flex items-center gap-1"><Loader2 className="size-3 animate-spin" aria-hidden /> Saving</span>
            : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : ''}
        </span>
      </div>
      <Row label="Looking to" htmlFor={requirementFieldId(lead.id)}>
        <div className="grid grid-cols-2 gap-1">
          <SelectField id={requirementFieldId(lead.id)} value={r.intent} options={INTENTS} disabled={ro} onChange={(v) => v && save({ intent: v }, { immediate: true })} />
          <SelectField value={r.segment} options={SEGMENTS} disabled={ro} onChange={(v) => v && save({ segment: v }, { immediate: true })} />
        </div>
      </Row>
      <Row label="Type">
        <Chips value={r.propertyTypes as never[]} options={com ? TYPES_COM : TYPES_RES} disabled={ro} onChange={(v) => save({ propertyTypes: v as RequirementPatch['propertyTypes'] })} />
      </Row>
      {!com && (
        <Row label="BHK">
          <div className="grid grid-cols-2 gap-1">
            <CommitInput ariaLabel="BHK from" placeholder="From" inputMode="decimal" value={r.bhkMin} format={numFmt} parse={numParse} disabled={ro} onCommit={(v) => save({ bhkMin: v as number | null })} />
            <CommitInput ariaLabel="BHK to" placeholder="To" inputMode="decimal" value={r.bhkMax} format={numFmt} parse={numParse} disabled={ro} onCommit={(v) => save({ bhkMax: v as number | null })} />
          </div>
        </Row>
      )}
      {isRent ? (
        <>
          <Row label="Rent up to">
            <CommitInput ariaLabel="Rent up to" testId="req-rent-max" placeholder="e.g. 85k" value={r.rentMaxPaise} format={moneyFmt} parse={moneyParse} disabled={ro} onCommit={(v) => save({ rentMaxPaise: v as number | null })} />
          </Row>
          <Row label="Deposit up to">
            <CommitInput ariaLabel="Deposit up to" placeholder="e.g. 3 lakh" value={r.depositMaxPaise} format={moneyFmt} parse={moneyParse} disabled={ro} onCommit={(v) => save({ depositMaxPaise: v as number | null })} />
          </Row>
        </>
      ) : (
        <Row label="Budget">
          <div className="grid grid-cols-2 gap-1">
            <CommitInput ariaLabel="Budget from" testId="req-budget-min" placeholder="From" value={r.budgetMinPaise} format={moneyFmt} parse={moneyParse} disabled={ro} onCommit={(v) => save({ budgetMinPaise: v as number | null })} />
            <CommitInput ariaLabel="Budget up to" testId="req-budget-max" placeholder="e.g. 1.5 cr" value={r.budgetMaxPaise} format={moneyFmt} parse={moneyParse} disabled={ro} onCommit={(v) => save({ budgetMaxPaise: v as number | null })} />
          </div>
        </Row>
      )}
      <Row label="Carpet sq ft">
        <div className="grid grid-cols-2 gap-1">
          <CommitInput ariaLabel="Carpet from" placeholder="From" inputMode="numeric" value={r.carpetMinSqft} format={numFmt} parse={numParse} disabled={ro} onCommit={(v) => save({ carpetMinSqft: v as number | null })} />
          <CommitInput ariaLabel="Carpet to" placeholder="To" inputMode="numeric" value={r.carpetMaxSqft} format={numFmt} parse={numParse} disabled={ro} onCommit={(v) => save({ carpetMaxSqft: v as number | null })} />
        </div>
      </Row>
      <Row label="Localities">
        <MicroMarketPicker value={r.microMarketIds} options={lead.microMarkets} disabled={ro} onChange={(v) => save({ microMarketIds: v })} />
      </Row>
      {isRent ? (
        <>
          <Row label="Move in by">
            <CommitInput type="date" ariaLabel="Move in by" value={r.moveInBy} format={textFmt} parse={textParse} disabled={ro} onCommit={(v) => save({ moveInBy: v as string | null })} />
          </Row>
          <Row label="Tenant">
            <SelectField value={r.tenantProfile as (typeof TENANT)[number][0] | null} options={TENANT} allowEmpty disabled={ro} onChange={(v) => save({ tenantProfile: v }, { immediate: true })} />
          </Row>
        </>
      ) : (
        <>
          <Row label="Possession">
            <SelectField value={r.possession as (typeof POSSESSION)[number][0] | null} options={POSSESSION} allowEmpty disabled={ro} onChange={(v) => save({ possession: v }, { immediate: true })} />
          </Row>
          <Row label="Financing">
            <SelectField value={r.financing as (typeof FINANCING)[number][0] | null} options={FINANCING} allowEmpty disabled={ro} onChange={(v) => save({ financing: v }, { immediate: true })} />
          </Row>
          <Row label="Purpose">
            <SelectField value={r.purpose as (typeof PURPOSE)[number][0] | null} options={PURPOSE} allowEmpty disabled={ro} onChange={(v) => save({ purpose: v }, { immediate: true })} />
          </Row>
        </>
      )}
      <Row label="Furnishing">
        <Chips value={r.furnishing as never[]} options={com ? FURNISHING_COM : FURNISHING_RES} disabled={ro} onChange={(v) => save({ furnishing: v as RequirementPatch['furnishing'] })} />
      </Row>
      <Row label="NRI">
        <label className="inline-flex items-center gap-2 px-2 text-ui">
          <input type="checkbox" checked={r.isNri} disabled={ro} onChange={(e) => save({ isNri: e.target.checked }, { immediate: true })} /> Buyer is an NRI
        </label>
      </Row>
      <Row label="Notes">
        <CommitInput ariaLabel="Locality notes" placeholder="Near school, high floor, park facing" value={r.localityNotes} format={textFmt} parse={textParse} disabled={ro} onCommit={(v) => save({ localityNotes: v as string | null })} />
      </Row>
    </section>
  );
}
