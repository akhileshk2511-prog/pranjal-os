import * as React from 'react';
import { cn } from '@/lib/utils';

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4 px-4 pt-6 pb-4 md:px-6', className)}>
      <div className="min-w-0">
        <h1 className="font-display text-h2 font-bold text-fg">{title}</h1>
        {description ? <p className="mt-1 text-ui text-fg-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
