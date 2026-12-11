import * as React from 'react';
import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm text-ui font-medium transition-colors duration-(--duration-micro) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-fg hover:bg-primary-hover',
        secondary: 'border border-border bg-surface text-fg hover:bg-neutral-50 dark:hover:bg-surface-raised',
        ghost: 'text-fg hover:bg-neutral-100 dark:hover:bg-surface-raised',
        subtle: 'bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-surface-raised dark:text-fg',
        danger: 'bg-danger text-white hover:bg-danger-text',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 max-md:h-11',
        md: 'h-9 px-4 max-md:h-11',
        lg: 'h-11 px-5 text-body',
        icon: 'size-9 max-md:size-11',
        'icon-sm': 'size-8 max-md:size-11',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ComponentProps<'button'>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
