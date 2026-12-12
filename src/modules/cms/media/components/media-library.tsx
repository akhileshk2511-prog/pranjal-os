'use client';
// Media library: folders, bulk upload (drop or pick), grid with multi-select, alt text and captions,
// AI caption suggestions (mock unless live), move and archive.
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Field, inputCls, textareaCls } from '@/modules/cms/blog/components/field';
import { acceptAiCaption, archiveMedia, createFolder, deleteFolder, moveMedia, suggestCaptions, updateMediaMeta } from '../actions';
import type { FolderRow, LibraryItem } from '../queries';

/** Tags the system relies on (library vs listing photos, watermarking). Kept when an editor edits tags. */
const SYSTEM_TAGS = new Set(['library', 'listing', 'seed', 'placeholder', 'watermark']);

function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function MediaLibrary({
  items, total, page, pageSize, folders, counts, folder, q, missingAlt, canEdit, canDelete,
}: {
  items: LibraryItem[];
  total: number;
  page: number;
  pageSize: number;
  folders: FolderRow[];
  counts: { all: number; unfiled: number; listings: number };
  folder: string;
  q: string;
  missingAlt: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [picked, setSelected] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [newFolder, setNewFolder] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const focus = items.find((i) => i.id === focusId) ?? null;

  // Selection only counts files on the current page.
  const selected = picked.filter((id) => items.some((i) => i.id === id));

  // Variants are built by the worker; refresh while any new upload is still processing.
  const processing = items.some((i) => !i.processed);
  useEffect(() => {
    if (!processing) return;
    const t = setTimeout(() => router.refresh(), 2500);
    return () => clearTimeout(t);
  }, [processing, items, router]);

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    router.push(`/app/cms/media?${next.toString()}`);
  };

  async function upload(files: File[]) {
    if (!files.length) return;
    const uploadFolder = folder !== 'all' && folder !== 'unfiled' && folder !== 'listings' ? folder : '';
    let done = 0;
    const errors: string[] = [];
    setUploading({ done: 0, total: files.length });
    // Small batches keep each request quick and show progress.
    for (let i = 0; i < files.length; i += 5) {
      const fd = new FormData();
      if (uploadFolder) fd.set('folderId', uploadFolder);
      for (const f of files.slice(i, i + 5)) fd.append('files', f);
      try {
        const res = await fetch('/api/cms/media/upload', { method: 'POST', body: fd });
        const json = (await res.json()) as { uploaded?: number; errors?: string[]; error?: string };
        done += json.uploaded ?? 0;
        errors.push(...(json.errors ?? []), ...(json.error ? [json.error] : []));
      } catch {
        errors.push('Upload interrupted. Check your connection.');
      }
      setUploading({ done: Math.min(files.length, i + 5), total: files.length });
    }
    setUploading(null);
    if (done) toast.success(`${done} ${done === 1 ? 'file' : 'files'} uploaded`);
    for (const e of errors.slice(0, 3)) toast.error(e);
    router.refresh();
  }

  const run = (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error ?? 'Something went wrong');
      toast.success(ok);
      router.refresh();
    });

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const folderLink = (key: string, label: string, n: number) => (
    <li key={key}>
      <button
        type="button"
        onClick={() => go({ folder: key === 'all' ? null : key })}
        aria-current={folder === key ? 'page' : undefined}
        className={cn('flex w-full items-center justify-between rounded-xs px-2 py-1.5 text-left text-ui', folder === key ? 'bg-primary text-primary-fg' : 'hover:bg-neutral-100')}
      >
        <span className="truncate">{label}</span>
        <span className="text-caption opacity-80">{n}</span>
      </button>
    </li>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
      <nav aria-label="Folders" className="flex flex-col gap-3">
        <ul className="flex flex-col gap-0.5" data-testid="folders">
          {folderLink('all', 'All uploads', counts.all)}
          {folderLink('unfiled', 'Not in a folder', counts.unfiled)}
          {folders.map((f) => folderLink(f.id, f.name, f.count))}
          {folderLink('listings', 'Listing photos', counts.listings)}
        </ul>
        {canEdit ? (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newFolder.trim()) return;
              run(async () => {
                const r = await createFolder({ name: newFolder });
                if (r.ok) setNewFolder('');
                return r;
              }, 'Folder created');
            }}
          >
            <input className={`${inputCls} flex-1`} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="New folder" aria-label="New folder name" data-testid="new-folder" />
            <Button type="submit" size="sm" variant="secondary" disabled={pending}>Add</Button>
          </form>
        ) : null}
        {canDelete && folders.some((f) => f.id === folder && f.count === 0) ? (
          <Button variant="ghost" size="sm" onClick={() => run(async () => { const r = await deleteFolder({ id: folder }); if (r.ok) go({ folder: null }); return r; }, 'Folder deleted')}>Delete this empty folder</Button>
        ) : null}
      </nav>

      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <form className="flex-1" onSubmit={(e) => { e.preventDefault(); go({ q: new FormData(e.currentTarget).get('q') as string }); }}>
            <input name="q" defaultValue={q} placeholder="Search name, alt text or tag" aria-label="Search media" className={inputCls} />
          </form>
          <label className="flex items-center gap-1.5 text-ui"><input type="checkbox" checked={missingAlt} onChange={(e) => go({ missing: e.target.checked ? '1' : null })} /> Missing alt text</label>
        </div>

        {canEdit && folder !== 'listings' ? (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void upload(Array.from(e.dataTransfer.files)); }}
            className={cn('mb-4 flex flex-col items-center gap-2 rounded-md border-2 border-dashed p-5 text-center text-ui', dragOver ? 'border-primary bg-brand-50' : 'border-border')}
          >
            <p>Drop images or PDFs here, up to 50 at a time.</p>
            <input ref={fileRef} type="file" multiple accept="image/*,application/pdf" className="sr-only" data-testid="media-upload" onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={Boolean(uploading)}>Choose files</Button>
            {uploading ? <p role="status" className="text-caption text-fg-muted">Uploading {uploading.done} of {uploading.total}</p> : null}
            <p className="text-caption text-fg-muted">Location data is removed from photos. Large images are resized.</p>
          </div>
        ) : null}

        {selected.length ? (
          <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-sm border border-border bg-surface-raised p-2 text-ui" data-testid="bulk-bar">
            <span className="font-medium">{selected.length} selected</span>
            {canEdit ? (
              <>
                <select
                  aria-label="Move to folder"
                  className={`${inputCls} w-44`}
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    run(() => moveMedia({ ids: selected, folderId: v === '__none' ? null : v }), 'Moved');
                  }}
                >
                  <option value="">Move to folder</option>
                  <option value="__none">No folder</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => suggestCaptions({ ids: selected }), 'Suggestions ready. Review each one before using it.')} data-testid="suggest-captions">Suggest captions</Button>
              </>
            ) : null}
            {canDelete ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => { const r = await archiveMedia({ ids: selected }); if (r.ok) setSelected([]); return r; }, 'Archived')}>Archive</Button> : null}
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
          </div>
        ) : null}

        {items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-10 text-center text-ui text-fg-muted">{q || missingAlt ? 'Nothing matches.' : 'No files here yet.'}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" data-testid="media-grid">
            {items.map((m) => {
              const on = selected.includes(m.id);
              return (
                <li key={m.id} className={cn('group relative overflow-hidden rounded-sm border', focusId === m.id ? 'border-primary ring-2 ring-primary/30' : 'border-border')} data-testid="media-item">
                  <button type="button" className="block w-full text-left" onClick={() => setFocusId(m.id)} aria-label={`Details for ${m.originalName ?? 'file'}`}>
                    {m.kind === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element -- admin thumbnails from our own media bucket
                      <img src={m.thumbUrl} alt={m.alt ?? ''} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-neutral-100 object-cover" style={m.blurDataUrl ? { backgroundImage: `url(${m.blurDataUrl})`, backgroundSize: 'cover' } : undefined} />
                    ) : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center bg-neutral-100 text-h4 font-bold text-fg-muted">PDF</span>
                    )}
                    <span className="block truncate px-2 pt-1 text-caption text-fg">{m.originalName ?? 'File'}</span>
                    <span className="flex flex-wrap gap-1 px-2 pb-2 pt-0.5">
                      {m.kind === 'image' && !m.alt ? <Badge variant="warning">No alt</Badge> : null}
                      {m.aiCaption && m.caption !== m.aiCaption ? <Badge variant="info">Suggestion</Badge> : null}
                      {!m.processed ? <Badge>Processing</Badge> : null}
                    </span>
                  </button>
                  <label className="absolute left-1.5 top-1.5 flex size-7 items-center justify-center rounded-xs bg-surface/90 shadow-sm">
                    <input type="checkbox" checked={on} onChange={() => toggle(m.id)} aria-label={`Select ${m.originalName ?? 'file'}`} />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex items-center justify-between text-ui text-fg-muted">
          <span>{total} {total === 1 ? 'file' : 'files'}</span>
          <span className="flex gap-2">
            {page > 0 ? <Button size="sm" variant="secondary" onClick={() => go({ page: String(page - 1) })}>Previous</Button> : null}
            {(page + 1) * pageSize < total ? <Button size="sm" variant="secondary" onClick={() => go({ page: String(page + 1) })}>Next</Button> : null}
          </span>
        </div>
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start" aria-label="File details">
        {focus ? <Details key={focus.id + (focus.alt ?? '') + (focus.aiCaption ?? '') + (focus.caption ?? '')} item={focus} canEdit={canEdit} pending={pending} run={run} /> : (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-ui text-fg-muted">Pick a file to see its details and edit alt text.</p>
        )}
      </aside>
    </div>
  );
}

function Details({
  item, canEdit, pending, run,
}: {
  item: LibraryItem;
  canEdit: boolean;
  pending: boolean;
  run: (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, ok: string) => void;
}) {
  const [alt, setAlt] = useState(item.alt ?? '');
  const [caption, setCaption] = useState(item.caption ?? '');
  const system = item.tags.filter((t) => SYSTEM_TAGS.has(t));
  const [tags, setTags] = useState(item.tags.filter((t) => !SYSTEM_TAGS.has(t)).join(', '));
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4" data-testid="media-details">
      {item.kind === 'image' ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin preview from our media bucket
        <img src={item.thumbUrl} alt="" className="w-full rounded-sm" />
      ) : null}
      <p className="break-all text-caption text-fg-muted">
        {item.originalName}, {sizeLabel(item.sizeBytes)}{item.width && item.height ? `, ${item.width} x ${item.height}` : ''}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(new URL(item.url, window.location.origin).toString()); toast.success('Link copied'); }}>Copy link</Button>
        <a href={item.url} target="_blank" rel="noreferrer" className="self-center text-ui text-primary underline">Open</a>
      </div>
      {item.aiCaption ? (
        <div className="rounded-sm bg-info/10 p-2 text-ui" data-testid="ai-suggestion">
          <p className="text-caption font-semibold text-info-text">Suggested caption</p>
          <p>{item.aiCaption}</p>
          {item.aiTags.length ? <p className="text-caption text-fg-muted">Tags: {item.aiTags.join(', ')}</p> : null}
          {canEdit && item.caption !== item.aiCaption ? (
            <Button size="sm" variant="secondary" className="mt-1" disabled={pending} onClick={() => run(() => acceptAiCaption({ id: item.id }), 'Suggestion used')} data-testid="use-suggestion">Use suggestion</Button>
          ) : null}
        </div>
      ) : canEdit && item.kind === 'image' ? (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => suggestCaptions({ ids: [item.id] }), 'Suggestion ready')}>Suggest a caption</Button>
      ) : null}
      {item.kind === 'image' ? (
        <Field label="Alt text" hint="Describe what the photo shows, for screen readers and search.">
          <textarea className={textareaCls} rows={2} value={alt} onChange={(e) => setAlt(e.target.value)} disabled={!canEdit} data-testid="media-alt" />
        </Field>
      ) : null}
      <Field label="Caption"><input className={inputCls} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!canEdit} /></Field>
      <Field label="Tags" hint="Comma separated"><input className={inputCls} value={tags} onChange={(e) => setTags(e.target.value)} disabled={!canEdit} /></Field>
      {canEdit ? (
        <Button
          disabled={pending}
          data-testid="media-save"
          onClick={() =>
            run(
              () => updateMediaMeta({
                id: item.id, alt, caption,
                tags: [...new Set([...system, ...tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)])],
              }),
              'Saved',
            )
          }
        >
          Save details
        </Button>
      ) : null}
    </div>
  );
}
