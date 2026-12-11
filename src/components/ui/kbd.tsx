import * as React from 'react';
import { cn } from '@/lib/utils';

export function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-border bg-neutral-50 px-1 font-sans text-caption font-medium text-fg-muted dark:bg-surface-raised',
        className,
      )}
      {...props}
    />
  );
}
