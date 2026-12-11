'use client';
import * as React from 'react';
import { ScrollArea as S } from 'radix-ui';
import { cn } from '@/lib/utils';

export function ScrollArea({ className, children, ...props }: React.ComponentProps<typeof S.Root>) {
  return (
    <S.Root className={cn('relative overflow-hidden', className)} {...props}>
      <S.Viewport className="size-full rounded-[inherit] focus-visible:outline-2 focus-visible:outline-ring">{children}</S.Viewport>
      <S.Scrollbar orientation="vertical" className="flex w-2 touch-none p-px select-none">
        <S.Thumb className="relative flex-1 rounded-full bg-neutral-300 dark:bg-neutral-600" />
      </S.Scrollbar>
      <S.Corner />
    </S.Root>
  );
}
