'use client';
// Live broadcast view: refreshes every few seconds while sending, shows funnel counts and every recipient.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Ban, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';
import { cancelBroadcastAction, sendBroadcastNow } from '../actions';
import type { BroadcastStats, RecipientRow } from '../service';

const TONE: Record<string, 'success' | 'info' | 'neutral' | 'warning' | 'danger'> = {
  read: 'success', delivered: 'info', sent: 'neutral', queued: 'neutral', failed: 'danger', skipped: 'warning', received: 'info',
};

export function StatTiles({ stats, extra = [] }: { stats: BroadcastStats; extra?: { label: string; value: number }[] }) {
  const tiles = [
    { label: 'Recipients', value: stats.total },
    { label: 'Sent', value: stats.sent },
    { label: 'Delivered', value: stats.delivered },
    { label: 'Read', value: stats.read },
    ...extra,
    { label: 'Skipped', value: stats.optedOut },
    { label: 'Failed', value: stats.failed },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" data-testid="broadcast-stats">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-lg border border-border bg-surface p-3">
          <dt className="text-caption text-fg-muted">{t.label}</dt>
          <dd className="font-display text-h3 font-semibold tabular-nums" data-stat={t.label.toLowerCase()}>
            {t.value.toLocaleString('en-IN')}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function BroadcastDetail({
  id,
  status,
  stats,
  recipients,
  canEdit,
  scheduledAt,
}: {
  id: string;
  status: string;
  stats: BroadcastStats;
  recipients: RecipientRow[];
  canEdit: boolean;
  scheduledAt: string | null;
}) {
  const router = useRouter();
  const live = status === 'sending' || status === 'scheduled';
  React.useEffect(() => {
    if (!live && stats.sent === stats.read) return;
    const t = setInterval(() => router.refresh(), live ? 2000 : 6000);
    return () => clearInterval(t);
  }, [live, router, stats.sent, stats.read]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant={status === 'completed' ? 'success' : status === 'sending' ? 'info' : status === 'cancelled' || status === 'failed' ? 'danger' : 'neutral'} data-testid="broadcast-status">
          {status}
        </Badge>
        {scheduledAt && status === 'scheduled' ? (
          <span className="text-ui-sm text-fg-muted">
            Goes out {formatDate(scheduledAt)} at {formatTime(scheduledAt)}
          </span>
        ) : null}
        {canEdit && (status === 'draft' || status === 'scheduled') ? (
          <Button
            size="sm"
            onClick={async () => {
              const r = await sendBroadcastNow({ id });
              if (!r.ok) toast.error(r.error);
              router.refresh();
            }}
          >
            <Send aria-hidden /> Send now
          </Button>
        ) : null}
        {canEdit && live ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              const r = await cancelBroadcastAction({ id });
              if (!r.ok) toast.error(r.error);
              else toast.success('Cancelled. Messages already sent stay sent.');
              router.refresh();
            }}
          >
            <Ban aria-hidden /> Cancel
          </Button>
        ) : null}
      </div>
      <StatTiles stats={stats} extra={[{ label: 'Replied', value: stats.replied }]} />
      <section aria-label="Recipients">
        <h2 className="mb-2 text-ui font-semibold">Recipients</h2>
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-ui-sm">
            <thead className="bg-neutral-50 text-left text-fg-muted dark:bg-surface-raised">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Lead</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody data-testid="recipient-rows">
              {recipients.map((r) => (
                <tr key={r.id} className="border-t border-border" data-status={r.status}>
                  <td className="px-3 py-2">{r.contactName}</td>
                  <td className="px-3 py-2 tabular-nums text-fg-muted">{r.leadCode ?? ''}</td>
                  <td className="px-3 py-2">
                    <Badge variant={TONE[r.status] ?? 'neutral'}>{r.status}</Badge>
                  </td>
                  <td className="px-3 py-2 text-fg-muted">{r.skippedLabel ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
