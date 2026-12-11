'use client';
import * as React from 'react';
import { Tooltip as T } from 'radix-ui';
import { cn } from '@/lib/utils';

export function TooltipProvider({ delayDuration = 300, ...props }: React.ComponentProps<typeof T.Provider>) {
  return <T.Provider delayDuration={delayDuration} {...props} />;
}
export const Tooltip = T.Root;
export const TooltipTrigger = T.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, ...props }: React.ComponentProps<typeof T.Content>) {
  return (
    <T.Portal>
      <T.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          'z-50 flex items-center gap-2 rounded-sm bg-neutral-900 px-2 py-1 text-ui-sm text-white shadow-md data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-(--duration-fast) dark:bg-neutral-100 dark:text-neutral-900',
          className,
        )}
        {...props}
      >
        {children}
      </T.Content>
    </T.Portal>
  );
}
