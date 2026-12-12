'use client';
import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Toggle chip. size="xl" for the kiosk (64 px tall touch target), "md" for the front desk. */
export function Chip({
  pressed,
  onToggle,
  children,
  size = 'md',
  testId,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  size?: 'md' | 'xl';
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      data-testid={testId}
      className={cn(
        'press inline-flex select-none items-center justify-center gap-2 rounded-full border font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        size === 'xl' ? 'min-h-16 px-6 text-body-lg' : 'min-h-9 px-3.5 text-ui max-md:min-h-11',
        pressed
          ? 'border-brand-600 bg-brand-600 text-white dark:border-brand-400 dark:bg-brand-500'
          : 'border-border bg-surface text-fg hover:border-brand-300 hover:bg-brand-50 dark:hover:bg-surface-raised',
      )}
    >
      {pressed ? <Check className={size === 'xl' ? 'size-5' : 'size-4'} aria-hidden /> : null}
      {children}
    </button>
  );
}

export function ChipGroup({ label, children, id }: { label: string; children: React.ReactNode; id: string }) {
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2">
      <span id={id} className="text-ui font-semibold text-fg-muted">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** RFC 4122 v4 id; works on plain http LAN addresses where crypto.randomUUID is missing. */
export function clientUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // insecure context: fall through
    }
  }
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
