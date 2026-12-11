import { Skeleton } from '@/components/ui/skeleton';

/** Matches the shell layout exactly so nothing shifts when the session resolves. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh bg-bg" aria-busy="true" aria-label="Loading">
      <div className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface md:flex">
        <div className="flex h-14 items-center border-b border-border px-3">
          <Skeleton className="h-6 w-28" />
        </div>
        <div className="flex flex-col gap-2 p-3">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      </div>
      <div className="flex flex-1 flex-col">
        <div className="flex h-14 items-center gap-2 border-b border-border bg-surface px-4">
          <Skeleton className="h-9 w-full max-w-md" />
        </div>
        <div className="p-6">
          <Skeleton className="h-8 w-64" />
        </div>
      </div>
    </div>
  );
}
