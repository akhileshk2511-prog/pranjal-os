import * as React from 'react';
import { cn } from '@/lib/utils';

/** Skeletons must match final layout exactly (design-system 6.3). */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" aria-hidden className={cn('skeleton-shimmer rounded-sm', className)} {...props} />;
}
