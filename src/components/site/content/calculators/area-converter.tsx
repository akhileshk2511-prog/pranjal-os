'use client';
import * as React from 'react';
import { convertArea, DEFAULT_BUILT_UP_LOADING_PCT, DEFAULT_SUPER_LOADING_PCT, type AreaKind } from '@/lib/calculators/area';
import { Disclaimer, NumberField, ResultRow } from './fields';

const KINDS: { value: AreaKind; label: string }[] = [
  { value: 'carpet', label: 'Carpet' },
  { value: 'built_up', label: 'Built-up' },
  { value: 'super_built_up', label: 'Super built-up' },
];

export function AreaConverter() {
  const [value, setValue] = React.useState(700);
  const [from, setFrom] = React.useState<AreaKind>('carpet');
  const [bu, setBu] = React.useState(DEFAULT_BUILT_UP_LOADING_PCT);
  const [sb, setSb] = React.useState(DEFAULT_SUPER_LOADING_PCT);
  const r = convertArea(value, from, bu, sb);
  return (
    <section aria-labelledby="ac-h" className="rounded-3xl bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.3)] ring-1 ring-sand-line sm:p-8">
      <h2 id="ac-h" className="font-display text-h2 font-bold tracking-display text-ink">Carpet, built-up and super built-up converter</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NumberField id="ac-value" label="Area" suffix="sq ft" value={value} onChange={setValue} step={10} />
        <div className="flex flex-col gap-1">
          <label htmlFor="ac-from" className="text-sm font-medium text-ink">This area is</label>
          <select id="ac-from" className="h-11 rounded-lg border border-line bg-white px-3" value={from} onChange={(e) => setFrom(e.target.value as AreaKind)}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </div>
        <NumberField id="ac-bu" label="Built-up loading" suffix="% over carpet" value={bu} onChange={setBu} />
        <NumberField id="ac-sb" label="Super built-up loading" suffix="% over carpet" value={sb} onChange={setSb} />
      </div>
      <dl className="mt-4">
        <ResultRow label="Carpet (RERA)" value={`${r.carpet.toLocaleString('en-IN')} sq ft (${r.carpetSqm} sq m)`} strong />
        <ResultRow label="Built-up" value={`${r.builtUp.toLocaleString('en-IN')} sq ft`} />
        <ResultRow label="Super built-up" value={`${r.superBuiltUp.toLocaleString('en-IN')} sq ft`} />
      </dl>
      <Disclaimer>Loadings differ by building. The defaults are typical assumptions, not figures for any specific project. Ask for the RERA carpet area in writing.</Disclaimer>
    </section>
  );
}
