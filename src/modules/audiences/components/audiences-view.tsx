'use client';
import { Button } from '@/components/ui/button';
import { formatRelative } from '@/lib/format';
import { StatusBadge, useRun } from '@/modules/bookings/components/bits';
import { syncAudience } from '../actions';
import type { AudienceSegmentRow } from '../queries';

const PLATFORMS = [['meta', 'Meta'], ['google', 'Google']] as const;

export function AudiencesView({ rows, canSync }: { rows: AudienceSegmentRow[]; canSync: boolean }) {
  const { run, pending } = useRun();
  if (!rows.length) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No segments yet. Build one under Segments first.</p>;
  return (
    <div className="grid gap-3" data-testid="audiences">
      {rows.map((g) => (
        <section key={g.id} className="grid gap-3 rounded-lg border border-border bg-surface p-4 md:grid-cols-[1fr_auto]" data-segment={g.name}>
          <div>
            <h2 className="font-display text-h4 font-semibold">{g.name}</h2>
            <p className="text-ui text-fg-muted">
              {g.members.toLocaleString('en-IN')} people, <span data-testid="consented">{g.consented.toLocaleString('en-IN')}</span> agreed to ads matching. Only they are uploaded.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {PLATFORMS.map(([p, label]) => {
              const sync = g.syncs.find((x) => x.platform === p);
              return (
                <div key={p} className="grid min-w-56 gap-1 rounded-md border border-border p-3" data-platform={p}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{label}</span>
                    {sync ? <StatusBadge status={sync.status === 'succeeded' ? 'cleared' : sync.status} /> : null}
                  </div>
                  {sync?.lastSyncedAt ? (
                    <p className="text-ui-sm text-fg-muted" data-testid="sync-counts">
                      {sync.uploaded?.toLocaleString('en-IN')} uploaded, about {sync.matched?.toLocaleString('en-IN')} matched, {formatRelative(sync.lastSyncedAt)}
                    </p>
                  ) : (
                    <p className="text-ui-sm text-fg-muted">Not uploaded yet</p>
                  )}
                  {sync?.error ? <p className="text-ui-sm text-fg-muted">{sync.error}</p> : null}
                  {canSync ? (
                    <Button size="sm" variant="secondary" disabled={pending || sync?.status === 'running'} onClick={() => run(() => syncAudience({ segmentId: g.id, platform: p }), `Uploading to ${label}`)}>
                      {sync ? 'Sync again' : `Send to ${label}`}
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
