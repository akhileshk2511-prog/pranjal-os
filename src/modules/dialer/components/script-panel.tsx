'use client';
// Right column of the call screen: the queue's script with lead variables filled in, and objection snippets search.
import * as React from 'react';
import { formatBhk, formatINRCompact } from '@/lib/format';
import { renderScript, searchObjections, type ScriptVars } from '@/modules/scripts/render';
import type { DialerLead, SessionSetup } from '../types';
import { budgetOf } from './lead-context';

export function scriptVarsFor(lead: DialerLead, setup: SessionSetup): ScriptVars {
  const bhk = lead.bhkMax ?? lead.bhkMin;
  const budget = budgetOf(lead);
  const rent = lead.intent === 'rent' || lead.intent === 'lease';
  return {
    'lead.first_name': lead.firstName,
    'lead.name': lead.name,
    'lead.locality': lead.microMarkets[0] ?? lead.localities ?? null,
    'lead.bhk': bhk ? formatBhk(bhk) : null,
    'lead.budget': budget ? `${formatINRCompact(budget)}${rent ? '/month' : ''}` : null,
    'lead.purpose': lead.intent,
    'lead.source': lead.sourceName,
    'caller.first_name': setup.callerFirstName,
    'org.name': setup.orgName,
  };
}

export function ScriptPanel({ setup, lead, searchRef }: { setup: SessionSetup; lead: DialerLead | null; searchRef: React.RefObject<HTMLInputElement | null> }) {
  const [q, setQ] = React.useState('');
  const script = setup.script;
  const vars = React.useMemo(() => (lead ? scriptVarsFor(lead, setup) : {}), [lead, setup]);
  const objections = React.useMemo(() => searchObjections(script?.objections ?? [], q), [script, q]);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Script" className="rounded-md border border-border bg-surface p-4">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="text-ui font-semibold">Script</h3>
          {script ? <span className="text-caption text-fg-muted">{script.name} · v{script.version}</span> : null}
        </div>
        {script ? (
          <div className="flex flex-col gap-3">
            {script.sections.map((s, i) => (
              <div key={i}>
                <p className="text-caption font-semibold uppercase tracking-wide text-fg-muted">{s.title}</p>
                <p className="whitespace-pre-line text-ui">{renderScript(s.body, vars)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-ui text-fg-muted">No script for this queue yet. A manager can add one in Settings, Call scripts.</p>
        )}
      </section>
      <section aria-label="Objection snippets" className="rounded-md border border-border bg-surface p-4">
        <label className="flex flex-col gap-1">
          <span className="text-ui font-semibold">
            Objections <span className="text-caption font-normal text-fg-muted">press / to search</span>
          </span>
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQ('');
                e.currentTarget.blur();
                e.stopPropagation();
              }
            }}
            placeholder="Too expensive, need to think, broker fee"
            className="h-8 rounded-sm border border-border bg-surface px-2 text-ui focus-visible:outline-2 focus-visible:outline-ring"
          />
        </label>
        <ul className="mt-2 flex max-h-72 flex-col gap-2 overflow-auto">
          {objections.length === 0 ? <li className="text-ui text-fg-muted">{script?.objections.length ? 'No match.' : 'No snippets yet.'}</li> : null}
          {objections.map((o, i) => (
            <li key={i} className="rounded-sm bg-neutral-50 p-2 text-ui dark:bg-surface-raised">
              <p className="font-medium">&ldquo;{o.trigger}&rdquo;</p>
              <p className="text-fg-muted">{renderScript(o.reply, vars)}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
