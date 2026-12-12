'use client';
// Custom report builder: pick what to report on, group it, choose the numbers, filter, preview, then save.
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { fetchDimensionValues, previewCustomReport, saveCustomReport } from '../actions';
import type { EntityOption } from '../custom';
import { PRESET_LABEL } from '../range';
import type { ReportResult } from '../types';
import { ReportChartView, ReportTable } from './report-table';

export interface BuilderInitial {
  id: string | null;
  name: string;
  visibility: 'private' | 'org';
  definition: {
    object: string;
    mode: 'summary' | 'list';
    groupBy: string[];
    measures: string[];
    fields: string[];
    filters: { field: string; value: string }[];
    chart: 'bar' | 'line' | 'none';
  };
}

const field = 'h-9 rounded-sm border border-border bg-surface px-2 text-ui max-md:h-11';
const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-ui transition-colors', on ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface text-fg hover:border-primary');

function toggle(list: string[], key: string, max: number): string[] {
  if (list.includes(key)) return list.filter((k) => k !== key);
  return list.length >= max ? [...list.slice(1), key] : [...list, key];
}

export function ReportBuilder({ entities, initial, canShare }: { entities: EntityOption[]; initial: BuilderInitial; canShare: boolean }) {
  const router = useRouter();
  const [def, setDef] = useState(initial.definition);
  const [name, setName] = useState(initial.name);
  const [visibility, setVisibility] = useState(initial.visibility);
  const [preset, setPreset] = useState<keyof typeof PRESET_LABEL>('90d');
  const [result, setResult] = useState<ReportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterField, setFilterField] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const entity = useMemo(() => entities.find((e) => e.key === def.object) ?? entities[0]!, [entities, def.object]);

  useEffect(() => {
    if (!filterField) return;
    let live = true;
    fetchDimensionValues(def.object, filterField).then((v) => live && setValues(v)).catch(() => live && setValues([]));
    return () => {
      live = false;
    };
  }, [def.object, filterField]);

  const setObject = (object: string) => {
    const e = entities.find((x) => x.key === object)!;
    setDef({ object, mode: 'summary', groupBy: [e.dims[0]!.key], measures: [e.measures[0]!.key], fields: e.fields.slice(0, 3).map((f) => f.key), filters: [], chart: 'bar' });
    setFilterField('');
    setResult(null);
  };

  const preview = () => {
    setError(null);
    start(async () => {
      const r = await previewCustomReport({ definition: def, range: { preset, from: null, to: null } });
      if (!r.ok) {
        setError(r.error);
        setResult(null);
        return;
      }
      setResult(r.data);
    });
  };

  const save = () => {
    setError(null);
    start(async () => {
      const r = await saveCustomReport({ id: initial.id, name, description: null, visibility, definition: def });
      if (!r.ok) {
        setError(Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error);
        return;
      }
      toast.success('Report saved');
      router.push(`/app/reports/saved/${r.data.id}`);
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <div className="grid content-start gap-5 rounded-md border border-border bg-surface p-4" data-testid="builder">
        <label className="grid gap-1 text-caption text-fg-muted">
          Report on
          <select className={field} value={def.object} onChange={(e) => setObject(e.target.value)} data-testid="builder-object">
            {entities.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
          </select>
        </label>
        <div className="flex w-fit rounded-sm border border-border p-0.5 text-ui" role="radiogroup" aria-label="Layout">
          {(['summary', 'list'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={def.mode === m} className={cn('rounded-xs px-3 py-1', def.mode === m ? 'bg-primary text-primary-fg' : 'text-fg-muted')} onClick={() => setDef({ ...def, mode: m })}>
              {m === 'summary' ? 'Totals by group' : 'List of rows'}
            </button>
          ))}
        </div>
        {def.mode === 'summary' ? (
          <>
            <fieldset className="grid gap-2">
              <legend className="text-caption text-fg-muted">Group by (up to 2)</legend>
              <div className="flex flex-wrap gap-1.5">
                {entity.dims.map((d) => (
                  <button key={d.key} type="button" aria-pressed={def.groupBy.includes(d.key)} className={chip(def.groupBy.includes(d.key))} onClick={() => setDef({ ...def, groupBy: toggle(def.groupBy, d.key, 2) })} data-testid={`dim-${d.key}`}>
                    {d.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="text-caption text-fg-muted">Numbers</legend>
              <div className="flex flex-wrap gap-1.5">
                {entity.measures.map((m) => (
                  <button key={m.key} type="button" aria-pressed={def.measures.includes(m.key)} className={chip(def.measures.includes(m.key))} onClick={() => setDef({ ...def, measures: toggle(def.measures, m.key, 6) })} data-testid={`measure-${m.key}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1 text-caption text-fg-muted">
              Chart
              <select className={field} value={def.chart} onChange={(e) => setDef({ ...def, chart: e.target.value as 'bar' | 'line' | 'none' })}>
                <option value="bar">Bars</option>
                <option value="line">Line over time</option>
                <option value="none">No chart</option>
              </select>
            </label>
          </>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="text-caption text-fg-muted">Columns</legend>
            <div className="flex flex-wrap gap-1.5">
              {entity.fields.map((f) => (
                <button key={f.key} type="button" aria-pressed={def.fields.includes(f.key)} className={chip(def.fields.includes(f.key))} onClick={() => setDef({ ...def, fields: toggle(def.fields, f.key, 12) })}>
                  {f.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset className="grid gap-2">
          <legend className="text-caption text-fg-muted">Filters</legend>
          {def.filters.map((f, i) => (
            <div key={`${f.field}-${i}`} className="flex items-center justify-between gap-2 rounded-sm bg-neutral-50 px-2 py-1 text-ui dark:bg-surface-raised">
              <span>{entity.dims.find((d) => d.key === f.field)?.label ?? f.field} is {f.value}</span>
              <button type="button" className="text-caption text-fg-muted hover:text-fg" onClick={() => setDef({ ...def, filters: def.filters.filter((_, j) => j !== i) })} aria-label="Remove filter">Remove</button>
            </div>
          ))}
          <div className="flex gap-2">
            <select className={cn(field, 'flex-1')} value={filterField} onChange={(e) => { setFilterField(e.target.value); setValues([]); }} aria-label="Filter on" data-testid="filter-field">
              <option value="">Add a filter</option>
              {entity.dims.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
            </select>
            {filterField ? (
              <select className={cn(field, 'flex-1')} value="" aria-label="Filter value" data-testid="filter-value"
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDef({ ...def, filters: [...def.filters, { field: filterField, value: e.target.value }].slice(0, 6) });
                  setFilterField('');
                }}>
                <option value="">{values.length ? 'Pick a value' : 'Loading'}</option>
                {values.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            ) : null}
          </div>
        </fieldset>
        <label className="grid gap-1 text-caption text-fg-muted">
          Preview period
          <select className={field} value={preset} onChange={(e) => setPreset(e.target.value as keyof typeof PRESET_LABEL)}>
            {(Object.keys(PRESET_LABEL) as (keyof typeof PRESET_LABEL)[]).map((p) => <option key={p} value={p}>{PRESET_LABEL[p]}</option>)}
          </select>
        </label>
        <Button onClick={preview} disabled={pending} data-testid="builder-preview">{pending ? 'Running' : 'Preview'}</Button>
        <div className="grid gap-2 border-t border-border pt-4">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Report name" aria-label="Report name" data-testid="builder-name" />
          {canShare ? (
            <label className="inline-flex items-center gap-2 text-ui">
              <input type="checkbox" checked={visibility === 'org'} onChange={(e) => setVisibility(e.target.checked ? 'org' : 'private')} />
              Share with everyone who can open reports
            </label>
          ) : null}
          <Button variant="secondary" onClick={save} disabled={pending || name.trim().length < 2} data-testid="builder-save">Save report</Button>
        </div>
        {error ? <p className="text-ui text-danger-text" role="alert" data-testid="builder-error">{error}</p> : null}
      </div>
      <div className="grid content-start gap-4" data-testid="builder-result">
        {result ? (
          <>
            <p className="text-caption text-fg-muted">{result.rows.length.toLocaleString('en-IN')} rows in {result.ms.toLocaleString('en-IN')} ms</p>
            {result.chart ? <ReportChartView chart={result.chart} columns={result.columns} rows={result.rows} /> : null}
            <ReportTable result={result} />
          </>
        ) : (
          <p className="rounded-md border border-dashed border-border p-10 text-center text-ui text-fg-muted">Pick what to report on and press Preview.</p>
        )}
      </div>
    </div>
  );
}
