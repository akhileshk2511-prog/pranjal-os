'use client';
// Image picker dialog for the blog and area editors. Lists library images, with search; uploads open the
// library in a new tab so the editor keeps its unsaved state.
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { findImages } from '../actions';
import type { LibraryItem } from '../queries';

export function ImagePicker({
  open, onOpenChange, onPick, title = 'Choose an image',
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onPick: (item: LibraryItem) => void;
  title?: string;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => start(async () => setItems(await findImages(q))), q ? 200 : 0);
    return () => clearTimeout(t);
  }, [open, q]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Pick from the media library. Search by file name or alt text to include listing photos.{' '}
            <a href="/app/cms/media" target="_blank" rel="noreferrer" className="text-primary underline">Upload new images</a>
          </DialogDescription>
        </DialogHeader>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search images"
          aria-label="Search images"
          className="h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui"
        />
        <div className="max-h-[60vh] overflow-y-auto" aria-busy={pending}>
          {items === null ? (
            <p className="p-6 text-center text-ui text-fg-muted">Loading images</p>
          ) : items.length === 0 ? (
            <p className="p-6 text-center text-ui text-fg-muted">No images found. Upload some in the media library first.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="picker-grid">
              {items.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(m);
                      onOpenChange(false);
                    }}
                    className="group block w-full overflow-hidden rounded-sm border border-border text-left focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnails from our own media bucket */}
                    <img src={m.thumbUrl} alt={m.alt ?? ''} loading="lazy" className="aspect-[4/3] w-full object-cover group-hover:opacity-90" />
                    <span className="block truncate px-2 py-1 text-caption text-fg-muted">{m.originalName ?? 'Image'}</span>
                    {!m.alt ? <span className="block px-2 pb-1 text-caption text-warning-text">No alt text</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
