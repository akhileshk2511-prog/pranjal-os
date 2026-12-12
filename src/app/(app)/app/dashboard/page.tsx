import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatRelative } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { refreshDashboardAction } from '@/modules/dashboards/actions';
import { canSwitchDashboards, DASHBOARD_KEYS, DASHBOARDS, defaultDashboardFor, isDashboardKey } from '@/modules/dashboards/catalog';
import { DashboardTile } from '@/modules/dashboards/components/tile';
import { DEFAULT_PERIOD, isPeriod, PERIOD_LABEL, PERIODS, periodRange, previousLabel } from '@/modules/dashboards/period';
import { loadDashboard } from '@/modules/dashboards/queries';
import type { DashboardKey } from '@/modules/dashboards/types';

export const metadata: Metadata = { title: 'Dashboard' };

type SP = Promise<{ view?: string; period?: string }>;
const pill = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  if (!can(session, 'dashboards', 'view')) {
    return <EmptyState title="You do not have access to dashboards" description="Ask a director if you need one for your role." />;
  }
  const mine = defaultDashboardFor(session.roleKey);
  const switcher = canSwitchDashboards(session.roleKey);
  const key: DashboardKey | null = switcher && isDashboardKey(sp.view) ? sp.view : mine;
  if (!key) {
    return <EmptyState title="There is no dashboard for your role yet" description="Your home page has what you need for today." action={<Button asChild variant="secondary"><Link href="/app">Go to My day</Link></Button>} />;
  }
  const periodKey = isPeriod(sp.period) ? sp.period : DEFAULT_PERIOD;
  const period = periodRange(periodKey);
  const data = await loadDashboard(session, key, period);
  const href = (v: DashboardKey, p: string) => `/app/dashboard?${switcher && v !== mine ? `view=${v}&` : ''}period=${p}`;

  return (
    <>
      <PageHeader
        title={`${data.dashboard.label} dashboard`}
        description={
          <>
            {data.dashboard.description}{' '}
            <span data-testid="dash-freshness">{data.refreshedAt ? `Numbers updated ${formatRelative(data.refreshedAt).toLowerCase()}.` : 'Numbers are being prepared.'}</span>
          </>
        }
        actions={
          <form action={refreshDashboardAction}>
            <Button type="submit" variant="secondary" size="sm" data-testid="dash-refresh">
              <RefreshCw className="size-4" aria-hidden /> Refresh
            </Button>
          </form>
        }
      />
      <div className="grid gap-4 px-4 pb-8 md:px-6">
        <div className="flex flex-wrap gap-3">
          {switcher ? (
            <nav className="flex w-fit flex-wrap rounded-sm border border-border p-0.5 text-ui" aria-label="Dashboard" data-testid="dash-switch">
              {DASHBOARD_KEYS.map((k) => (
                <Link key={k} href={href(k, periodKey)} aria-current={k === key ? 'page' : undefined} className={pill(k === key)}>
                  {DASHBOARDS[k].label}
                </Link>
              ))}
            </nav>
          ) : null}
          <nav className="flex w-fit flex-wrap rounded-sm border border-border p-0.5 text-ui" aria-label="Period" data-testid="dash-period">
            {PERIODS.map((p) => (
              <Link key={p} href={href(key, p)} aria-current={p === periodKey ? 'page' : undefined} className={pill(p === periodKey)}>
                {PERIOD_LABEL[p]}
              </Link>
            ))}
          </nav>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="dashboard" data-dashboard={key} data-ms={data.ms}>
          {data.tiles.map((t) => (
            <DashboardTile key={t.def.key} tile={t} period={periodKey} previousLabel={previousLabel(period)} />
          ))}
        </div>
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="px-4 pt-6 md:px-6">
      <Skeleton className="h-8 w-72" />
      <Skeleton className="mt-2 h-4 w-96" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<DashboardSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
