'use client';
// Left column of the call screen: who we are calling, their requirement (editable inline) and the last five interactions.
import * as React from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatBhk, formatINRCompact, formatRelative, parseINR } from '@/lib/format';
import { QUICK_FIELDS } from '@/modules/scripts/schema';
import type { DialerLead } from '../types';

export interface QuickEdits {
  bhk?: number | null;
  budgetPaise?: number | null;
  localities?: string | null;
  possession?: 'immediate' | 'within_3m' | 'within_6m' | 'within_1y' | 'beyond_1y' | 'flexible' | null;
  furnishing?: ('unfurnished' | 'semi_furnished' | 'fully_furnished' | 'bare_shell' | 'warm_shell' | 'plug_and_play')[];
  temperature?: 'hot' | 'warm' | 'cold';
}

const POSSESSION: { v: NonNullable<QuickEdits['possession']>; l: string }[] = [
  { v: 'immediate', l: 'Immediate' },
  { v: 'within_3m', l: 'Within 3 months' },
  { v: 'within_6m', l: 'Within 6 months' },
  { v: 'within_1y', l: 'Within a year' },
  { v: 'beyond_1y', l: 'Beyond a year' },
  { v: 'flexible', l: 'Flexible' },
];
const FURNISHING: { v: NonNullable<QuickEdits['furnishing']>[number]; l: string }[] = [
  { v: 'unfurnished', l: 'Unfurnished' },
  { v: 'semi_furnished', l: 'Semi furnished' },
  { v: 'fully_furnished', l: 'Fully furnished' },
];
const TEMP_VARIANT = { hot: 'danger', warm: 'warning', cold: 'info' } as const;

const field = 'h-8 w-full rounded-sm border border-border bg-surface px-2 text-ui text-fg focus-visible:outline-2 focus-visible:outline-ring';

export function budgetOf(lead: DialerLead): number | null {
  const rent = lead.intent === 'rent' || lead.intent === 'lease';
  return rent ? lead.rentMaxPaise : lead.budgetMaxPaise;
}

export function LeadContext({ lead, quick, onQuick, quickKeys }: { lead: DialerLead; quick: QuickEdits; onQuick: (q: QuickEdits) => void; quickKeys: string[] }) {
  const keys = quickKeys.length ? quickKeys : QUICK_FIELDS.map((f) => f.key);
  const rent = lead.intent === 'rent' || lead.intent === 'lease';
  const bhk = quick.bhk !== undefined ? quick.bhk : lead.bhkMax ?? lead.bhkMin;
  const budget = quick.budgetPaise !== undefined ? quick.budgetPaise : budgetOf(lead);
  const temp = quick.temperature ?? lead.temperature ?? 'warm';
  const [budgetText, setBudgetText] = React.useState(budget ? formatINRCompact(budget) : '');

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Lead" className="rounded-md border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-h3 font-semibold" data-testid="dialer-lead-name">
              {lead.name}
            </h2>
            <p className="text-ui text-fg-muted">
              <span className="tabular-nums">{lead.phoneMasked}</span>
              {lead.code ? <> · {lead.code}</> : null}
            </p>
          </div>
          <Badge variant={TEMP_VARIANT[temp]}>{temp === 'hot' ? 'Hot' : temp === 'warm' ? 'Warm' : 'Cold'}</Badge>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-ui">
          <dt className="text-fg-muted">Stage</dt>
          <dd>{lead.stageName ?? 'Not set'}</dd>
          <dt className="text-fg-muted">Source</dt>
          <dd>{lead.sourceName ?? 'Unknown'}</dd>
          <dt className="text-fg-muted">Attempts</dt>
          <dd className="tabular-nums">{lead.attempts}</dd>
          {lead.lastDisposition ? (
            <>
              <dt className="text-fg-muted">Last outcome</dt>
              <dd>{lead.lastDisposition}</dd>
            </>
          ) : null}
        </dl>
        {lead.leadId ? (
          <Link href={`/app/leads/${lead.leadId}`} target="_blank" className="mt-2 inline-block text-ui text-primary hover:underline">
            Open lead record
          </Link>
        ) : null}
      </section>

      <section aria-label="Requirement" className="rounded-md border border-border bg-surface p-4">
        <h3 className="mb-2 text-ui font-semibold">Requirement {rent ? '(rent)' : lead.intent ? `(${lead.intent})` : ''}</h3>
        <div className="grid grid-cols-2 gap-2 text-ui">
          {keys.includes('bhk') ? (
            <label className="flex flex-col gap-1">
              <span className="text-caption text-fg-muted">BHK</span>
              <input
                className={field}
                inputMode="decimal"
                defaultValue={bhk ?? ''}
                placeholder={bhk ? formatBhk(bhk) : 'Add'}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  onQuick({ ...quick, bhk: v === '' ? null : Number(v) || null });
                }}
              />
            </label>
          ) : null}
          {keys.includes('budget') ? (
            <label className="flex flex-col gap-1">
              <span className="text-caption text-fg-muted">{rent ? 'Rent up to' : 'Budget up to'}</span>
              <input
                className={field}
                value={budgetText}
                placeholder="e.g. 85k or 1.2 Cr"
                onChange={(e) => setBudgetText(e.target.value)}
                onBlur={() => {
                  const p = budgetText.trim() ? parseINR(budgetText) : null;
                  if (p !== null) setBudgetText(formatINRCompact(p));
                  onQuick({ ...quick, budgetPaise: p });
                }}
              />
            </label>
          ) : null}
          {keys.includes('localities') ? (
            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-caption text-fg-muted">Localities</span>
              <input
                className={field}
                defaultValue={quick.localities ?? lead.localities ?? lead.microMarkets.join(', ')}
                onChange={(e) => onQuick({ ...quick, localities: e.target.value })}
              />
            </label>
          ) : null}
          {keys.includes('possession') ? (
            <label className="flex flex-col gap-1">
              <span className="text-caption text-fg-muted">Move-in</span>
              <select
                className={field}
                defaultValue={quick.possession ?? lead.possession ?? ''}
                onChange={(e) => onQuick({ ...quick, possession: (e.target.value || null) as QuickEdits['possession'] })}
              >
                <option value="">Not set</option>
                {POSSESSION.map((p) => (
                  <option key={p.v} value={p.v}>
                    {p.l}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {keys.includes('furnishing') ? (
            <label className="flex flex-col gap-1">
              <span className="text-caption text-fg-muted">Furnishing</span>
              <select
                className={field}
                defaultValue={quick.furnishing?.[0] ?? lead.furnishing[0] ?? ''}
                onChange={(e) => onQuick({ ...quick, furnishing: e.target.value ? [e.target.value as NonNullable<QuickEdits['furnishing']>[number]] : [] })}
              >
                <option value="">Any</option>
                {FURNISHING.map((f) => (
                  <option key={f.v} value={f.v}>
                    {f.l}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {keys.includes('temperature') ? (
            <div className="col-span-2 flex flex-col gap-1">
              <span className="text-caption text-fg-muted">Interest</span>
              <div className="flex gap-1" role="radiogroup" aria-label="Interest">
                {(['hot', 'warm', 'cold'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={temp === t}
                    onClick={() => onQuick({ ...quick, temperature: t })}
                    className={`h-8 flex-1 rounded-sm border text-ui capitalize ${temp === t ? 'border-primary bg-primary text-primary-fg' : 'border-border text-fg-muted hover:text-fg'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section aria-label="Last interactions" className="rounded-md border border-border bg-surface p-4">
        <h3 className="mb-2 text-ui font-semibold">Last 5 interactions</h3>
        {lead.interactions.length === 0 ? (
          <p className="text-ui text-fg-muted">No history yet. This is the first touch.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {lead.interactions.map((i) => (
              <li key={i.id} className="text-ui">
                <p className="font-medium">{i.title}</p>
                {i.body ? <p className="line-clamp-2 text-fg-muted">{i.body}</p> : null}
                <p className="text-caption text-fg-muted">
                  {formatRelative(i.occurredAt)}
                  {i.actorName ? ` · ${i.actorName}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
