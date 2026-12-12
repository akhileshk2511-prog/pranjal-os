'use client';
// Pages list with a "New page" dialog, duplicate and delete. Rows open the builder.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/brand/empty-state';
import { formatDate } from '@/lib/format';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { createPage, deletePage, duplicatePage } from '../actions';
import { normalisePath, pathProblem } from '../schema';
import type { PageRow } from '../queries';

export function statusBadge(p: Pick<PageRow, 'status' | 'isLive' | 'hasChanges' | 'scheduledAt'>) {
  if (p.status === 'scheduled') return <Badge variant="info">Scheduled</Badge>;
  if (p.isLive && p.hasChanges) return <Badge variant="warning">Live, unpublished changes</Badge>;
  if (p.isLive) return <Badge variant="success">Live</Badge>;
  return <Badge variant="neutral">Draft</Badge>;
}

function slugify(t: string) {
  return normalisePath(t.replace(/[^a-zA-Z0-9 /-]/g, ''));
}

export function PagesList({ pages, canCreate, canDelete }: { pages: PageRow[]; canCreate: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [path, setPath] = React.useState('');
  const [pathTouched, setPathTouched] = React.useState(false);
  const [template, setTemplate] = React.useState<'landing' | 'campaign' | 'blank'>('landing');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();

  const effectivePath = pathTouched ? normalisePath(path) : title ? `/lp${slugify(title)}` : '';
  const problem = effectivePath ? pathProblem(effectivePath) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createPage({ title, path: effectivePath, template });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setOpen(false);
      router.push(`/app/cms/pages/${r.data.id}`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-ui-sm text-fg-muted">{pages.length} {pages.length === 1 ? 'page' : 'pages'}. The home page and listing pages are built in code.</p>
        {canCreate ? (
          <Button onClick={() => setOpen(true)} data-testid="new-page">
            <Plus aria-hidden /> New page
          </Button>
        ) : null}
      </div>
      {pages.length === 0 ? (
        <EmptyState title="No pages yet" description="Build landing pages for campaigns, areas or offers. They go live at the path you choose." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-ui">
            <thead className="border-b border-border text-left text-ui-sm text-fg-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Page</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Blocks</th>
                <th className="px-4 py-2 font-medium">Last change</th>
                <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="page-row">
                  <td className="px-4 py-2.5">
                    <Link href={`/app/cms/pages/${p.id}`} className="font-medium text-fg hover:text-primary">{p.title}</Link>
                    <div className="text-ui-sm text-fg-muted">{p.path}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    {statusBadge(p)}
                    {p.status === 'scheduled' && p.scheduledAt ? <div className="mt-1 text-caption text-fg-muted">{formatDate(p.scheduledAt)}</div> : null}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-fg-muted">{p.blockCount}</td>
                  <td className="px-4 py-2.5 text-fg-muted">{formatDate(p.updatedAt)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      {p.isLive ? (
                        <Button asChild variant="ghost" size="icon-sm" aria-label={`Open ${p.path} on the website`}>
                          <a href={p.path} target="_blank" rel="noopener"><ExternalLink aria-hidden /></a>
                        </Button>
                      ) : null}
                      {canCreate ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Duplicate ${p.title}`}
                          onClick={() =>
                            start(async () => {
                              const r = await duplicatePage({ id: p.id });
                              if (r.ok) router.push(`/app/cms/pages/${r.data.id}`);
                              else toast.error(r.error);
                            })
                          }
                        >
                          <Copy aria-hidden />
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${p.title}`}
                          onClick={() =>
                            start(async () => {
                              if (!window.confirm(`Delete "${p.title}"? ${p.isLive ? 'It will stop showing on the website.' : ''}`)) return;
                              const r = await deletePage({ id: p.id });
                              if (r.ok) {
                                toast.success('Page deleted');
                                router.refresh();
                              } else toast.error(r.error);
                            })
                          }
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>New page</DialogTitle>
              <DialogDescription>Pick a starting layout. You can change everything in the builder.</DialogDescription>
            </DialogHeader>
            <Field id="np-title" label="Title" error={errors.title}>
              <Input id="np-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required maxLength={140} />
            </Field>
            <Field id="np-path" label="Web address" hint={problem ?? 'Where the page lives on the website'} error={errors.path ?? (pathTouched && problem ? [problem] : undefined)}>
              <Input
                id="np-path"
                value={pathTouched ? path : effectivePath}
                onChange={(e) => {
                  setPathTouched(true);
                  setPath(e.target.value);
                }}
                placeholder="/lp/rent-in-lokhandwala"
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-ui font-medium">Layout</legend>
              {(
                [
                  ['landing', 'Landing page', 'Hero, text, listings, questions and a form'],
                  ['campaign', 'Campaign', 'Offer hero, listings and a form'],
                  ['blank', 'Blank', 'Just a hero to start'],
                ] as const
              ).map(([v, l, d]) => (
                <label key={v} className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2.5 has-checked:border-primary has-checked:bg-brand-50 dark:has-checked:bg-surface-raised">
                  <input type="radio" name="tpl" value={v} checked={template === v} onChange={() => setTemplate(v)} className="mt-1 accent-brand-600" />
                  <span>
                    <span className="block text-ui font-medium">{l}</span>
                    <span className="block text-ui-sm text-fg-muted">{d}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending || !title.trim() || !!problem} data-testid="create-page">
                {pending ? 'Creating' : 'Create and open builder'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
