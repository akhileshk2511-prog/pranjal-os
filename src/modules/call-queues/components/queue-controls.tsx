'use client';
// Calling list detail controls: go live (TRAI gate), pause, DND scrub, caller ID.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Pause, Play, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { activateQueue, pauseQueue, runDndScrub, updateQueueSettings } from '../actions';

export function QueueControls({
  queueId,
  status,
  listKind,
  uses140Series,
  callerIdNumber,
  dndScrub,
  problems,
  canEdit,
}: {
  queueId: string;
  status: 'draft' | 'active' | 'paused' | 'completed';
  listKind: 'enquired' | 'cold';
  uses140Series: boolean;
  callerIdNumber: string | null;
  dndScrub: string;
  problems: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(key);
    const r = await fn();
    setBusy(null);
    if (!r.ok) return void toast.error(r.error ?? 'Something went wrong');
    toast.success(ok);
    router.refresh();
  };
  const save140 = async (fd: FormData) => {
    await run('cid', () => updateQueueSettings({ queueId, uses140Series: fd.get('uses140') === 'on', callerIdNumber: String(fd.get('callerId') ?? '') || null }), 'Caller ID saved');
  };
  return (
    <div className="space-y-3">
      {problems.length ? (
        <div role="alert" className="rounded-md bg-warning/10 p-3 text-sm text-warning-text" data-testid="queue-compliance">
          {problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      ) : null}
      {canEdit ? (
        <div className="flex flex-wrap items-end gap-2">
          {status !== 'active' && status !== 'completed' ? (
            <Button size="sm" onClick={() => void run('go', () => activateQueue({ queueId }), 'List is live')} disabled={!!busy || problems.length > 0} data-testid="queue-activate">
              <Play aria-hidden /> Go live
            </Button>
          ) : null}
          {status === 'active' ? (
            <Button size="sm" variant="secondary" onClick={() => void run('pause', () => pauseQueue({ queueId }), 'List paused')} disabled={!!busy}>
              <Pause aria-hidden /> Pause
            </Button>
          ) : null}
          {listKind === 'cold' ? (
            <Button size="sm" variant="secondary" onClick={() => void run('scrub', () => runDndScrub({ queueId }), 'DND scrub done')} disabled={!!busy}>
              <ShieldCheck aria-hidden /> {dndScrub === 'done' ? 'Scrub again' : 'Run DND scrub'}
            </Button>
          ) : null}
          {listKind === 'cold' ? (
            <form action={save140} className="flex items-end gap-2">
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" name="uses140" defaultChecked={uses140Series} /> 140-series
              </label>
              <input name="callerId" defaultValue={callerIdNumber ?? ''} placeholder="140XXXXXXX" className="h-8 w-36 rounded-md border border-neutral-200 bg-white px-2 text-sm" aria-label="140-series caller ID" />
              <Button size="sm" variant="ghost" type="submit" disabled={!!busy}>
                Save
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
