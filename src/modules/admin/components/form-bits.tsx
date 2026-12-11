'use client';
import * as React from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export type FieldErrors = Record<string, string[] | undefined>;

export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string[] | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error?.length ? (
        <p id={`${id}-error`} role="alert" className="text-ui-sm text-danger-text">
          {error[0]}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-caption text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Accessible multi-select made of checkboxes in a scrollable box (small lists: teams, languages, micro-markets). */
export function CheckList({
  id,
  options,
  value,
  onChange,
  disabled,
}: {
  id: string;
  options: { id: string; name: string }[];
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
}) {
  if (options.length === 0) return <p className="text-ui-sm text-fg-muted">Nothing to pick yet.</p>;
  return (
    <div id={id} role="group" className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto rounded-sm border border-border p-2 sm:grid-cols-2">
      {options.map((o) => {
        const checked = value.includes(o.id);
        return (
          <label key={o.id} className="flex min-h-8 cursor-pointer items-center gap-2 rounded-xs px-1.5 text-ui hover:bg-neutral-50 max-md:min-h-11 dark:hover:bg-surface-raised">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-brand-600,#015DA1)]"
              checked={checked}
              disabled={disabled}
              onChange={() => onChange(checked ? value.filter((v) => v !== o.id) : [...value, o.id])}
            />
            <span className="truncate">{o.name}</span>
          </label>
        );
      })}
    </div>
  );
}

/** Native select styled like the Input primitive. Used inside forms where Radix Select adds little. */
export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-9 w-full rounded-sm border border-border bg-surface px-2 text-ui text-fg focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50 aria-invalid:border-danger max-md:h-11',
        className,
      )}
      {...props}
    />
  );
}
