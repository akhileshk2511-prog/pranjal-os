'use client';
// Redirect manager: add, edit, switch off, delete, bulk paste. Applies on the next request.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/brand/empty-state';
import { formatCount } from '@/lib/format';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { deleteRedirect, importRedirects, saveRedirect } from '../actions';
import type { RedirectRow } from '../queries';

interface Draft {
  id?: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  isActive: boolean;
}

export function RedirectsView({ rows, canEdit }: { rows: RedirectRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulk, setBulk] = React.useState('');
  const [q, setQ] = React.useState('');
  const [pending, start] = React.useTransition();
  const shown = q ? rows.filter((r) => r.fromPath.includes(q.toLowerCase()) || r.toPath.toLowerCase().includes(q.toLowerCase())) : rows;

  const submit = (d: Draft) =>
    start(async () => {
      const r = await saveRedirect(d);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setDraft(null);
      toast.success('Redirect saved. It works now');
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder="Search paths" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search redirects" />
        {canEdit ? (
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setBulkOpen(true)}>Paste many</Button>
            <Button onClick={() => { setErrors({}); setDraft({ fromPath: '', toPath: '', statusCode: 301, isActive: true }); }} data-testid="new-redirect">
              <Plus aria-hidden /> New redirect
            </Button>
          </div>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No redirects" description="When a page moves, add a redirect so old links and search results still work. Moving a live builder page adds one for you." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-ui">
            <thead className="border-b border-border text-left text-ui-sm text-fg-muted">
              <tr>
                <th className="px-4 py-2 font-medium">From</th>
                <th className="px-4 py-2 font-medium">To</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 text-right font-medium">Hits</th>
                <th className="px-4 py-2 font-medium">On</th>
                <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0" data-testid="redirect-row">
                  <td className="px-4 py-2 font-mono text-ui-sm">
                    <button type="button" className="text-left hover:text-primary" disabled={!canEdit} onClick={() => { setErrors({}); setDraft({ id: r.id, fromPath: r.fromPath, toPath: r.toPath, statusCode: r.statusCode, isActive: r.isActive }); }}>
                      {r.fromPath}
                    </button>
                    {r.isAuto ? <Badge variant="info" className="ml-2">Auto</Badge> : null}
                  </td>
                  <td className="px-4 py-2 font-mono text-ui-sm">{r.toPath}</td>
                  <td className="px-4 py-2 text-ui-sm">{r.statusCode === 301 || r.statusCode === 308 ? 'Permanent' : 'Temporary'} ({r.statusCode})</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatCount(r.hits)}</td>
                  <td className="px-4 py-2">
                    <Switch checked={r.isActive} disabled={!canEdit || pending} aria-label={`Redirect ${r.fromPath} on`} onCheckedChange={(c) => submit({ id: r.id, fromPath: r.fromPath, toPath: r.toPath, statusCode: r.statusCode, isActive: c })} />
                  </td>
                  <td className="px-4 py-2 text-right">
                    {canEdit ? (
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete redirect ${r.fromPath}`} onClick={() => start(async () => {
                        const res = await deleteRedirect({ id: r.id });
                        if (res.ok) router.refresh();
                        else toast.error(res.error);
                      })}>
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          {draft ? (
            <form onSubmit={(e) => { e.preventDefault(); submit(draft); }} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{draft.id ? 'Edit redirect' : 'New redirect'}</DialogTitle>
                <DialogDescription>Visitors and search engines going to the first path are sent to the second.</DialogDescription>
              </DialogHeader>
              <Field id="rd-from" label="From" hint="A path on this website, like /old-offer" error={errors.fromPath}>
                <Input id="rd-from" value={draft.fromPath} onChange={(e) => setDraft({ ...draft, fromPath: e.target.value })} required />
              </Field>
              <Field id="rd-to" label="To" hint="A path, or a full https:// address" error={errors.toPath}>
                <Input id="rd-to" value={draft.toPath} onChange={(e) => setDraft({ ...draft, toPath: e.target.value })} required />
              </Field>
              <Field id="rd-code" label="Type" error={errors.statusCode}>
                <select id="rd-code" className="h-9 rounded-md border border-border bg-surface px-2 text-ui" value={draft.statusCode} onChange={(e) => setDraft({ ...draft, statusCode: Number(e.target.value) })}>
                  <option value={301}>Permanent (301). Use for moved pages</option>
                  <option value={302}>Temporary (302). Use for short campaigns</option>
                  <option value={308}>Permanent, keep method (308)</option>
                  <option value={307}>Temporary, keep method (307)</option>
                </select>
              </Field>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={pending} data-testid="save-redirect">Save</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Paste redirects</DialogTitle>
            <DialogDescription>One per line: old path, new path, and optionally 302. Up to 500 lines.</DialogDescription>
          </DialogHeader>
          <Textarea rows={10} className="font-mono text-ui-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'/old-page /new-page\n/summer-offer /rent 302'} />
          <DialogFooter>
            <Button variant="secondary" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button disabled={pending || !bulk.trim()} onClick={() => start(async () => {
              const r = await importRedirects({ text: bulk });
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success(`Added ${r.data.added}${r.data.skipped.length ? `, skipped ${r.data.skipped.length}` : ''}`, { description: r.data.skipped.slice(0, 5).join('. ') || undefined });
              setBulkOpen(false);
              setBulk('');
              router.refresh();
            })}>Import</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
