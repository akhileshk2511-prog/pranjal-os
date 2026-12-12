'use client';
// Start the automation for one lead (by code) or a whole segment, and watch the runs land.
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/modules/admin/components/form-bits';
import { fetchRuns, startWorkflow } from '../actions';
import type { RunRow } from '../queries';
import { RunList } from './run-list';

export function RunPanel({ workflowId, canRun, segments, initialRuns }: { workflowId: string; canRun: boolean; segments: { id: string; name: string; count: number }[]; initialRuns: RunRow[] }) {
  const [runs, setRuns] = React.useState(initialRuns);
  const [code, setCode] = React.useState('');
  const [segmentId, setSegmentId] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [watchUntil, setWatchUntil] = React.useState(0);

  const refresh = React.useCallback(async () => {
    const r = await fetchRuns({ workflowId });
    if (r.ok) setRuns(r.data);
  }, [workflowId]);

  // Poll while something is moving: right after a start, and while a run is mid-step.
  React.useEffect(() => {
    const moving = runs.some((r) => r.status === 'running') || Date.now() < watchUntil;
    if (!moving) return;
    const t = setTimeout(() => void refresh(), 1000);
    return () => clearTimeout(t);
  }, [runs, watchUntil, refresh]);

  const start = async (input: { leadCode: string } | { segmentId: string }) => {
    setBusy(true);
    const r = await startWorkflow({ workflowId, ...input });
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(r.data.started ? `Started for ${r.data.started} ${r.data.started === 1 ? 'person' : 'people'}${r.data.skipped ? `, ${r.data.skipped} already in it` : ''}` : 'Everyone is already in this automation');
    setWatchUntil(Date.now() + 15_000);
    await refresh();
  };

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4" aria-label="Runs">
      <h2 className="text-ui font-semibold">Run it</h2>
      {canRun ? (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) void start({ leadCode: code.trim() });
            }}
          >
            <Input aria-label="Lead code" placeholder="Lead code, e.g. L-10421" value={code} onChange={(e) => setCode(e.target.value)} className="h-9" />
            <Button type="submit" variant="secondary" disabled={busy || !code.trim()} data-testid="run-lead">Start</Button>
          </form>
          {segments.length > 0 && (
            <div className="flex gap-2">
              <NativeSelect aria-label="Segment" value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
                <option value="">Everyone in a segment</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.count})</option>)}
              </NativeSelect>
              <Button variant="secondary" disabled={busy || !segmentId} onClick={() => void start({ segmentId })} data-testid="run-segment">Start</Button>
            </div>
          )}
        </>
      ) : (
        <p className="text-caption text-fg-muted">Save the automation and fix any problems before starting it.</p>
      )}
      <div className="flex items-center justify-between">
        <h3 className="text-ui-sm font-semibold">Recent runs</h3>
        <Button variant="link" size="sm" onClick={() => void refresh()}>Refresh</Button>
      </div>
      <RunList runs={runs} onChanged={() => void refresh()} />
    </section>
  );
}
