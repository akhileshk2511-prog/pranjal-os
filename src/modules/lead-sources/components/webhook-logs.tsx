'use client';
// Webhook logs viewer: every inbound lead event with status, resulting lead and replay for failures.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PROVIDER_BY_KEY, PROVIDERS, isProviderKey } from '../providers';
import type { WebhookLogRow } from '../queries';
import { replayEvent } from '../actions';

const STATUS_VARIANT: Record<string, 'success' | 'danger' | 'warning' | 'neutral' | 'info'> = {
  processed: 'success', failed: 'danger', duplicate: 'warning', ignored: 'neutral', received: 'info',
};

const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function WebhookLogs({ rows, canEdit }: { rows: WebhookLogRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [provider, setProvider] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [pending, start] = React.useTransition();
  const shown = rows.filter((r) => (!provider || r.provider === provider) && (!status || r.status === status));
  const replay = (id: string) =>
    start(async () => {
      const r = await replayEvent({ eventId: id });
      if (!r.ok) toast.error(r.error);
      else {
        if (r.data.status === 'processed') toast.success(`Replayed: lead ${r.data.leadCode}`);
        else toast.error(`Replay ${r.data.status}: ${r.data.error ?? ''}`);
        router.refresh();
      }
    });
  return (
    <div className="space-y-3" data-testid="webhook-logs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-ui-sm text-fg-muted">
          Provider{' '}
          <select className="ml-1 h-8 rounded-sm border border-border bg-surface px-2 text-ui-sm" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">All</option>
            {PROVIDERS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
          </select>
        </label>
        <label className="text-ui-sm text-fg-muted">
          Status{' '}
          <select className="ml-1 h-8 rounded-sm border border-border bg-surface px-2 text-ui-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {Object.keys(STATUS_VARIANT).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <Button size="sm" variant="ghost" onClick={() => router.refresh()}><RefreshCw /> Refresh</Button>
      </div>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-ui-sm">
          <thead className="bg-neutral-50 text-left text-fg-muted dark:bg-surface-raised">
            <tr>
              <th className="px-3 py-2 font-medium">Received</th>
              <th className="px-3 py-2 font-medium">Provider</th>
              <th className="px-3 py-2 font-medium">Event</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Lead</th>
              <th className="px-3 py-2 font-medium">Detail</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-fg-muted">No webhook events yet. Fire one from the Playground.</td></tr>
            ) : (
              shown.map((r) => (
                <tr key={r.id} className="border-t border-border" data-testid="webhook-log-row">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmt(r.createdAt)}</td>
                  <td className="px-3 py-2">{isProviderKey(r.provider) ? PROVIDER_BY_KEY[r.provider].name : r.provider}{r.isSimulated ? <Badge className="ml-1">sample</Badge> : null}</td>
                  <td className="px-3 py-2 text-fg-muted">{r.eventType}</td>
                  <td className="px-3 py-2"><Badge variant={STATUS_VARIANT[r.status] ?? 'neutral'}>{r.status}</Badge></td>
                  <td className="px-3 py-2">{r.leadId ? <Link className="text-primary hover:underline" href={`/app/leads/${r.leadId}`}>{r.leadCode ?? 'Open'}</Link> : <span className="text-fg-muted">None</span>}</td>
                  <td className="max-w-xs truncate px-3 py-2 text-fg-muted" title={r.error ?? r.idempotencyKey ?? ''}>{r.error ?? r.idempotencyKey ?? ''}</td>
                  <td className="px-3 py-2 text-right">
                    {canEdit && (r.status === 'failed' || r.status === 'ignored') ? (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => replay(r.id)}><RotateCcw /> Replay</Button>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
