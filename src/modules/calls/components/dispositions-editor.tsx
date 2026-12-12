'use client';
// Settings > Call outcomes. Inline table editor; one row saves at a time.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveDisposition } from '../disposition-actions';
import type { DispositionOption } from '../events';

export interface DispositionRow extends DispositionOption {
  position: number;
  isActive: boolean;
}

const CATEGORY_LABEL: Record<DispositionOption['category'], string> = {
  connected_positive: 'Connected, positive',
  connected_neutral: 'Connected, neutral',
  connected_negative: 'Connected, negative',
  callback: 'Call back',
  not_connected: 'Not connected',
  wrong_number: 'Wrong number',
  dnd: 'Do not call',
};

const cell = 'h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm';

function Row({ row, canEdit, onSaved }: { row: Partial<DispositionRow>; canEdit: boolean; onSaved: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const submit = async (fd: FormData) => {
    setBusy(true);
    const retry = String(fd.get('retry') ?? '').trim();
    const res = await saveDisposition({
      id: row.id,
      label: String(fd.get('label') ?? ''),
      category: fd.get('category') as DispositionOption['category'],
      hotkey: (String(fd.get('hotkey') ?? '') || null) as string | null,
      requiresFollowUp: fd.get('followUp') === 'on',
      endsQueueItem: fd.get('ends') === 'on',
      retryAfterMinutes: retry ? Number(retry) : null,
      position: Number(fd.get('position') ?? row.position ?? 100),
      isActive: fd.get('active') === 'on',
    });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success('Outcome saved');
    onSaved();
  };
  return (
    <form action={submit} className="grid grid-cols-2 items-center gap-2 border-b border-neutral-100 px-3 py-2 md:grid-cols-[3rem_1fr_12rem_4rem_6rem_auto_auto_auto_auto]" data-testid="disposition-row">
      <input name="position" type="number" defaultValue={row.position ?? 100} className={cell} aria-label="Order" disabled={!canEdit} />
      <input name="label" defaultValue={row.label ?? ''} placeholder="Outcome name" className={cell} aria-label="Outcome name" required disabled={!canEdit} />
      <select name="category" defaultValue={row.category ?? 'connected_neutral'} className={cell} aria-label="Category" disabled={!canEdit}>
        {Object.entries(CATEGORY_LABEL).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input name="hotkey" defaultValue={row.hotkey ?? ''} maxLength={1} placeholder="Key" className={cell} aria-label="Hotkey" disabled={!canEdit} />
      <input name="retry" type="number" min={5} defaultValue={row.retryAfterMinutes ?? ''} placeholder="Retry min" className={cell} aria-label="Retry after minutes" disabled={!canEdit} />
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" name="followUp" defaultChecked={row.requiresFollowUp ?? false} disabled={!canEdit} /> Follow-up
      </label>
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" name="ends" defaultChecked={row.endsQueueItem ?? true} disabled={!canEdit} /> Ends item
      </label>
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" name="active" defaultChecked={row.isActive ?? true} disabled={!canEdit} /> Active
      </label>
      {canEdit ? (
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          Save
        </Button>
      ) : (
        <span />
      )}
    </form>
  );
}

export function DispositionsEditor({ rows, canEdit }: { rows: DispositionRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const refresh = () => {
    setAdding(false);
    router.refresh();
  };
  return (
    <div className="rounded-lg border border-neutral-200 bg-white dark:bg-surface">
      <div className="hidden grid-cols-[3rem_1fr_12rem_4rem_6rem_auto_auto_auto_auto] gap-2 border-b border-neutral-200 px-3 py-2 text-xs font-medium text-fg-muted md:grid">
        <span>Order</span>
        <span>Outcome</span>
        <span>Category</span>
        <span>Key</span>
        <span>Retry (min)</span>
        <span className="col-span-4">Rules</span>
      </div>
      {rows.map((r) => (
        <Row key={r.id} row={r} canEdit={canEdit} onSaved={refresh} />
      ))}
      {adding ? <Row row={{}} canEdit={canEdit} onSaved={refresh} /> : null}
      {canEdit && !adding ? (
        <div className="p-3">
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add outcome
          </Button>
        </div>
      ) : null}
    </div>
  );
}
