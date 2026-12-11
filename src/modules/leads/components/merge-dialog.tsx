'use client';
// Merge two contacts: pick the survivor, then which value wins for each field. Activities, tasks, visits, leads,
// requirements and consents all move to the survivor (consents are copied, the originals stay as evidence).
import * as React from 'react';
import { ArrowLeftRight, GitMerge } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDate, formatPhone } from '@/lib/format';
import { fetchContactsForMerge } from '@/modules/contacts/actions';
import type { MergeContact } from '@/modules/contacts/queries';
import { mergeContactsAction } from '../actions';
import { MERGE_FIELDS, type MergeField } from '../schema';

const LABEL: Record<MergeField, string> = {
  fullName: 'Name', primaryPhone: 'Mobile', primaryEmail: 'Email', language: 'Language', city: 'City', ownerUserId: 'Contact owner', notes: 'Notes',
};
const show = (f: MergeField, v: unknown) => {
  if (v === null || v === undefined || v === '') return <span className="text-fg-muted">Empty</span>;
  if (f === 'primaryPhone' && typeof v === 'string' && /^\+91\d{10}$/.test(v)) return formatPhone(v);
  if (f === 'ownerUserId') return 'Set';
  return String(v);
};

export function MergeDialog({ contactIds, onClose, onMerged }: { contactIds: [string, string]; onClose: () => void; onMerged: (survivorId: string) => void }) {
  const [rows, setRows] = React.useState<MergeContact[] | null>(null);
  const [survivorIdx, setSurvivorIdx] = React.useState(0);
  const [winners, setWinners] = React.useState<Partial<Record<MergeField, 'survivor' | 'merged'>>>({});
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    fetchContactsForMerge(contactIds).then((r) => {
      if (!alive) return;
      // Older record survives by default: it usually carries the longer history.
      const sorted = [...r].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      setRows(sorted);
    });
    return () => {
      alive = false;
    };
  }, [contactIds]);

  const survivor = rows?.[survivorIdx];
  const merged = rows?.[1 - survivorIdx];
  const pick = (f: MergeField, side: 'survivor' | 'merged') => setWinners((w) => ({ ...w, [f]: side }));
  const winnerOf = (f: MergeField): 'survivor' | 'merged' => {
    if (winners[f]) return winners[f]!;
    const s = survivor?.[f];
    const m = merged?.[f];
    return (s === null || s === undefined || s === '') && m ? 'merged' : 'survivor';
  };

  const submit = async () => {
    if (!survivor || !merged) return;
    setBusy(true);
    const final = Object.fromEntries(MERGE_FIELDS.map((f) => [f, winnerOf(f)])) as Record<MergeField, 'survivor' | 'merged'>;
    const r = await mergeContactsAction({ survivorId: survivor.id, mergedId: merged.id, winners: final });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    const moved = Object.values(r.data.moved).reduce((a, b) => a + b, 0);
    toast.success(`Merged. ${moved} linked records moved to ${survivor.fullName}.`);
    onMerged(survivor.id);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Merge contacts</DialogTitle>
          <DialogDescription>Leads, activities, tasks, visits and consents move to the record you keep. The other record is archived.</DialogDescription>
        </DialogHeader>
        {!rows ? (
          <p className="text-ui text-fg-muted">Loading</p>
        ) : rows.length !== 2 ? (
          <p className="text-ui text-danger-text">You can only merge two contacts that you can edit.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-md bg-neutral-50 p-2 text-ui-sm dark:bg-surface-raised">
              <span>
                Keep <strong>{survivor!.fullName}</strong> ({survivor!.leadsCount} leads, added {formatDate(survivor!.createdAt)})
              </span>
              <Button size="sm" variant="ghost" onClick={() => { setSurvivorIdx(1 - survivorIdx); setWinners({}); }}>
                <ArrowLeftRight aria-hidden /> Swap
              </Button>
            </div>
            <div role="table" aria-label="Field winners" className="grid grid-cols-[120px_1fr_1fr] gap-x-2 gap-y-1 text-ui">
              <div role="columnheader" className="text-caption text-fg-muted">Field</div>
              <div role="columnheader" className="text-caption text-fg-muted">Keep <Badge variant="brand">survivor</Badge></div>
              <div role="columnheader" className="text-caption text-fg-muted">Merged in</div>
              {MERGE_FIELDS.map((f) => {
                const w = winnerOf(f);
                return (
                  <React.Fragment key={f}>
                    <div role="rowheader" className="py-1.5 text-ui-sm text-fg-muted">{LABEL[f]}</div>
                    {(['survivor', 'merged'] as const).map((side) => (
                      <label key={side} className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-sm border px-2 py-1.5 ${w === side ? 'border-primary bg-brand-50 dark:bg-surface-raised' : 'border-border'}`}>
                        <input type="radio" name={`w-${f}`} checked={w === side} onChange={() => pick(f, side)} className="size-4" />
                        <span className="truncate">{show(f, (side === 'survivor' ? survivor : merged)![f])}</span>
                      </label>
                    ))}
                  </React.Fragment>
                );
              })}
            </div>
            <p className="text-caption text-fg-muted">Roles, tags, other phones and emails are combined. This cannot be undone from here; the merge is logged with a full snapshot.</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || rows?.length !== 2} onClick={submit}>
            <GitMerge aria-hidden /> {busy ? 'Merging' : 'Merge'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
