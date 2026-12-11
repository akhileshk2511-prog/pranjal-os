import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function StatTile({ label, value, hint, className }: { label: string; value?: string; hint?: string; className?: string }) {
  return (
    <div className={cn('rounded-md border border-border bg-surface p-4 shadow-xs', className)}>
      <div className="text-ui-sm text-fg-muted">{label}</div>
      {value === undefined ? (
        <Skeleton className="mt-2 h-8 w-20" />
      ) : (
        <div className="tnum mt-1 font-display text-h1 font-bold text-fg">{value}</div>
      )}
      {hint ? <div className="mt-1 text-caption text-fg-muted">{hint}</div> : null}
    </div>
  );
}
