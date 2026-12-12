import type * as React from 'react';

export const inputCls = 'h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg placeholder:text-fg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring max-md:h-11';
export const textareaCls = 'w-full rounded-sm border border-border bg-surface px-3 py-2 text-ui text-fg placeholder:text-fg-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring';

export function Field({ label, hint, error, children, className }: { label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-ui ${className ?? ''}`}>
      <span className="font-medium text-fg">{label}</span>
      {children}
      {error ? <span className="text-caption text-danger-text">{error}</span> : hint ? <span className="text-caption text-fg-muted">{hint}</span> : null}
    </label>
  );
}

export function Counter({ value, limit }: { value: string; limit: number }) {
  const n = value.length;
  return <span className={n > limit ? 'text-warning-text' : 'text-fg-muted'}>{n} / {limit}</span>;
}
