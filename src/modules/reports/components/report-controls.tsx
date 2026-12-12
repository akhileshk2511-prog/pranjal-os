// Period and filter controls for a report: preset links and a plain GET form, so they work without client JS.
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PRESET_LABEL, rangeLabel, type RangePreset } from '../range';
import type { ReportFilterKey } from '../types';

export interface ControlState {
  preset: RangePreset;
  from: string;
  to: string;
  agent?: string | null;
  source?: string | null;
  project?: string | null;
}

export interface ControlOptions {
  agents: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}

export function queryString(s: Partial<ControlState>, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (s.preset && s.preset !== 'custom') q.set('preset', s.preset);
  else if (s.from && s.to) {
    q.set('preset', 'custom');
    q.set('from', s.from);
    q.set('to', s.to);
  }
  if (s.agent) q.set('agent', s.agent);
  if (s.source) q.set('source', s.source);
  if (s.project) q.set('project', s.project);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

const pill = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');
const selectCls = 'h-9 rounded-sm border border-border bg-surface px-2 text-ui max-md:h-11';

export function ReportControls({ base, state, usesDates, filters, options }: { base: string; state: ControlState; usesDates: boolean; filters: ReportFilterKey[]; options: ControlOptions }) {
  const showAgent = filters.includes('agent') && options.agents.length > 1;
  const showSource = filters.includes('source') && options.sources.length > 0;
  const showProject = filters.includes('project') && options.projects.length > 0;
  return (
    <div className="grid gap-3" data-testid="report-controls">
      {usesDates ? (
        <nav className="flex w-fit max-w-full flex-wrap rounded-sm border border-border p-0.5 text-ui" aria-label="Period">
          {(Object.keys(PRESET_LABEL) as (keyof typeof PRESET_LABEL)[]).map((p) => (
            <Link key={p} href={`${base}?${queryString({ ...state, preset: p })}`} aria-current={state.preset === p ? 'page' : undefined} className={pill(state.preset === p)} prefetch={false}>
              {PRESET_LABEL[p]}
            </Link>
          ))}
        </nav>
      ) : (
        <p className="text-ui text-fg-muted">A snapshot of today. The period does not apply.</p>
      )}
      <form method="get" action={base} className="flex flex-wrap items-end gap-2">
        {usesDates ? (
          <>
            <input type="hidden" name="preset" value="custom" />
            <label className="grid gap-1 text-caption text-fg-muted">
              From
              <input type="date" name="from" defaultValue={state.from} className={selectCls} required />
            </label>
            <label className="grid gap-1 text-caption text-fg-muted">
              To
              <input type="date" name="to" defaultValue={state.to} className={selectCls} required />
            </label>
          </>
        ) : null}
        {showAgent ? (
          <label className="grid gap-1 text-caption text-fg-muted">
            Person
            <select name="agent" defaultValue={state.agent ?? ''} className={selectCls} data-testid="filter-agent">
              <option value="">Everyone I can see</option>
              {options.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : null}
        {showSource ? (
          <label className="grid gap-1 text-caption text-fg-muted">
            Source
            <select name="source" defaultValue={state.source ?? ''} className={selectCls}>
              <option value="">All sources</option>
              {options.sources.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : null}
        {showProject ? (
          <label className="grid gap-1 text-caption text-fg-muted">
            Project
            <select name="project" defaultValue={state.project ?? ''} className={selectCls}>
              <option value="">All projects</option>
              {options.projects.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        ) : null}
        {usesDates || showAgent || showSource || showProject ? (
          <button type="submit" className={buttonVariants({ variant: 'secondary' })} data-testid="apply-filters">Apply</button>
        ) : null}
      </form>
      {usesDates ? <p className="text-caption text-fg-muted" data-testid="report-period">{rangeLabel(state.from, state.to)}</p> : null}
    </div>
  );
}
