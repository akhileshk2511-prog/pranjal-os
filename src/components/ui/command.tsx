'use client';
import * as React from 'react';
import { Command as C } from 'cmdk';
import { SearchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Command({ className, ...props }: React.ComponentProps<typeof C>) {
  return <C className={cn('flex size-full flex-col overflow-hidden rounded-lg bg-surface text-fg', className)} {...props} />;
}
export function CommandInput({ className, ...props }: React.ComponentProps<typeof C.Input>) {
  return (
    <div className="flex items-center gap-2 border-b border-border px-3">
      <SearchIcon className="size-4 shrink-0 text-fg-muted" aria-hidden />
      <C.Input
        className={cn('flex h-12 w-full bg-transparent text-body outline-none placeholder:text-fg-muted', className)}
        {...props}
      />
    </div>
  );
}
export function CommandList({ className, ...props }: React.ComponentProps<typeof C.List>) {
  return <C.List className={cn('max-h-[min(60vh,420px)] scroll-py-1 overflow-x-hidden overflow-y-auto p-1', className)} {...props} />;
}
export function CommandEmpty(props: React.ComponentProps<typeof C.Empty>) {
  return <C.Empty className="py-8 text-center text-ui text-fg-muted" {...props} />;
}
export function CommandGroup({ className, ...props }: React.ComponentProps<typeof C.Group>) {
  return (
    <C.Group
      className={cn(
        'overflow-hidden p-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-muted',
        className,
      )}
      {...props}
    />
  );
}
export function CommandItem({ className, ...props }: React.ComponentProps<typeof C.Item>) {
  return (
    <C.Item
      className={cn(
        'relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-2 text-ui outline-none data-[selected=true]:bg-brand-50 data-[selected=true]:text-brand-800 data-[disabled=true]:opacity-50 dark:data-[selected=true]:bg-surface-raised dark:data-[selected=true]:text-fg [&_svg]:size-4 [&_svg]:text-fg-muted',
        className,
      )}
      {...props}
    />
  );
}
export function CommandSeparator({ className, ...props }: React.ComponentProps<typeof C.Separator>) {
  return <C.Separator className={cn('-mx-1 h-px bg-border', className)} {...props} />;
}
