'use server';
// "Refresh now" on a dashboard: recomputes the daily rollups (no data changes, so no audit row) and re-renders.
import { refresh } from 'next/cache';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { refreshNow } from './queries';

export async function refreshDashboardAction(): Promise<void> {
  const session = await requireSession();
  if (!can(session, 'dashboards', 'view')) return;
  await refreshNow(session);
  refresh();
}
