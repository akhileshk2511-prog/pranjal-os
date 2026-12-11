import * as React from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-9 w-full min-w-0 rounded-sm border border-border bg-surface px-3 text-ui text-fg placeholder:text-fg-muted transition-colors duration-(--duration-micro) focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger max-md:h-11 max-md:text-body',
        className,
      )}
      {...props}
    />
  );
}
