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
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      <div className="flex h-11 items-center rounded-lg border border-line bg-white px-3 focus-within:ring-2 focus-within:ring-brand-600">
        {prefix ? <span className="mr-1 text-slate" aria-hidden>{prefix}</span> : null}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="w-full bg-transparent tabular-nums outline-none"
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
    <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? 'border-t border-line font-semibold text-ink' : 'text-slate'}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums text-ink" data-testid={strong ? 'calc-total' : undefined}>{value}</dd>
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
