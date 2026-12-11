import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, Lock } from 'lucide-react';
import { EmptyState } from '@/components/brand/empty-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function BackToSettings() {
  return (
    <Link href="/app/settings" className="inline-flex items-center gap-1 px-4 pt-4 text-ui-sm text-fg-muted hover:text-fg md:px-6">
      <ChevronLeft className="size-4" aria-hidden /> Settings
    </Link>
  );
}

export function NoAccess({ what }: { what: string }) {
  return (
    <div data-testid="no-access">
      <BackToSettings />
      <EmptyState
        title="You do not have access to this page"
        description={`${what} is managed by directors. If you need a change, ask a director or your manager.`}
        action={
          <Button asChild variant="secondary">
            <Link href="/app">Back to My day</Link>
          </Button>
        }
      />
      <span className="sr-only">
        <Lock aria-hidden /> No access
      </span>
    </div>
  );
}

export function SettingsBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-5xl px-4 pb-16 md:px-6', className)}>{children}</div>;
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="px-4 py-6 md:px-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="mb-6 h-8 w-56" />
      <div className="space-y-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

export function ReadOnlyNote() {
  return <p className="mb-4 rounded-sm bg-brand-50 px-3 py-2 text-ui-sm text-brand-700 dark:bg-surface-raised dark:text-fg">You can view this page. Only directors can make changes.</p>;
}
