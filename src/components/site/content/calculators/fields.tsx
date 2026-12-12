'use client';
// Tiny shared inputs for calculator islands. Plain elements, no UI library, to keep public JS small.
import * as React from 'react';

export function NumberField({
  id, label, value, onChange, suffix, prefix, step = 1, min = 0, max, hint,
}: {
  id: string; label: string; value: number; onChange: (n: number) => void;
  suffix?: string; prefix?: string; step?: number; min?: number; max?: number; hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="eyebrow text-[0.6875rem] text-slate">{label}</label>
      <div className="flex h-12 items-center rounded-xl border border-sand-line bg-ivory/60 px-4 transition-shadow focus-within:border-brand-600 focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-600/15">
        {prefix ? <span className="mr-1 text-slate" aria-hidden>{prefix}</span> : null}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="w-full bg-transparent font-display text-body font-semibold tabular-nums text-ink outline-none"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        {suffix ? <span className="ml-1 whitespace-nowrap text-slate" aria-hidden>{suffix}</span> : null}
      </div>
      {hint ? <p id={`${id}-hint`} className="text-xs text-slate">{hint}</p> : null}
    </div>
  );
}

export function ResultRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? 'my-2 flex-wrap rounded-2xl bg-navy px-5 py-4 text-white' : 'border-b border-sand-line px-1 py-3 text-slate last:border-b-0'}`}>
      <dt className={strong ? 'eyebrow text-brass' : undefined}>{label}</dt>
      <dd className={`tabular-nums ${strong ? 'font-display text-h2 font-bold text-white sm:text-h1' : 'font-semibold text-ink'}`} data-testid={strong ? 'calc-total' : undefined}>{value}</dd>
    </div>
  );
}

export function Disclaimer({ children }: { children?: React.ReactNode }) {
  return (
    <p className="mt-3 text-xs text-slate">
      {children ?? 'This is an estimate for planning only, not financial or legal advice. Confirm final figures with your bank and the sub-registrar.'}
    </p>
  );
}
