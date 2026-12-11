import * as React from 'react';
import { cn } from '@/lib/utils';

/** Line-art spiral trace used above empty-state messages (drawn by us, not the logo file). */
export function SpiralTrace({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" aria-hidden className={cn('text-neutral-300 dark:text-neutral-600', className)}>
      <path
        d="M36 64c15.5 0 28-12.5 28-28S51.5 8 36 8 10 19.5 10 34c0 11.6 9.4 21 21 21s19-8.5 19-19-7.6-16-16-16-13 6.3-13 13 4.5 10 10 10 8-3.6 8-8-2.7-6-6-6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-16 text-center', className)}>
      <SpiralTrace />
      <h2 className="font-display text-h3 font-semibold text-fg">{title}</h2>
      {description ? <p className="max-w-md text-ui text-fg-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
