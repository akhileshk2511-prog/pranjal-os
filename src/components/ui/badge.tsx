import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption font-medium whitespace-nowrap [&_svg]:size-3',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-neutral-50 text-neutral-700 dark:bg-surface-raised dark:text-fg',
        brand: 'border-transparent bg-brand-50 text-brand-700 dark:bg-brand-800 dark:text-brand-100',
        accent: 'border-transparent bg-crimson-50 text-crimson-700',
        success: 'border-transparent bg-success/10 text-success-text dark:text-success',
        warning: 'border-transparent bg-warning/10 text-warning-text dark:text-warning',
        danger: 'border-transparent bg-danger/10 text-danger-text dark:text-danger',
        info: 'border-transparent bg-info/10 text-info-text dark:text-info',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export function Badge({ className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
