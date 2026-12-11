'use client';
// Photo manager: drag and drop upload, drag to reorder (keyboard too), cover, room tags, remove with undo,
// photo-readiness checklist. Optimistic everywhere; the server reply reconciles.
import * as React from 'react';
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, GripVertical, ImagePlus, Loader2, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { reorderListingMedia, removeListingMedia, setCoverMedia, setMediaRoomTag } from '../actions';
import { ROOM_TAG_LABEL, ROOM_TAGS, type RoomTag, type Segment } from '../constants';
import { photoReadiness, READINESS_ITEMS } from '../service';
import type { ListingMediaItem } from '../types';

interface Props {
  listingId: string | null;
  segment: Segment;
  initial: ListingMediaItem[];
  /** Creates the listing draft on first drop when the form has not been saved yet. Returns the new id. */
  ensureListing?: () => Promise<string | null>;
  onChange?: (media: ListingMediaItem[]) => void;
  disabled?: boolean;
}

export function MediaManager({ listingId, segment, initial, ensureListing, onChange, disabled }: Props) {
  const [items, setItems] = React.useState<ListingMediaItem[]>(initial);
  const [uploading, setUploading] = React.useState(0);
  const [dragOver, setDragOver] = React.useState(false);
  const [watermark, setWatermark] = React.useState(true);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const idRef = React.useRef(listingId);
  React.useEffect(() => {
    if (listingId) idRef.current = listingId;
  }, [listingId]);

  const update = React.useCallback(
    (next: ListingMediaItem[]) => {
      setItems(next);
      onChange?.(next);
    },
    [onChange],
  );

  const readiness = photoReadiness(items, segment);

  async function upload(files: File[]) {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (images.length === 0) return;
    let id = idRef.current;
    if (!id && ensureListing) id = await ensureListing();
    if (!id) {
      toast.error('Fill in the basics first, then add photos');
      return;
    }
    idRef.current = id;
    setUploading((n) => n + images.length);
    // Send in small batches so the first photos appear quickly.
    const batches: File[][] = [];
    for (let i = 0; i < images.length; i += 4) batches.push(images.slice(i, i + 4));
    try {
      for (const batch of batches) {
        const fd = new FormData();
        fd.set('listingId', id);
        fd.set('watermark', watermark ? '1' : '0');
        for (const f of batch) fd.append('files', f, f.name);
        const res = await fetch('/api/media/upload', { method: 'POST', body: fd });
        const json = (await res.json().catch(() => ({}))) as { media?: ListingMediaItem[]; errors?: string[]; error?: string };
        if (json.media) update(json.media);
        for (const e of json.errors ?? []) toast.error(e);
        if (!res.ok && json.error) toast.error(json.error);
        setUploading((n) => Math.max(0, n - batch.length));
      }
    } catch {
      toast.error('Upload failed. Check your connection and try again.');
    } finally {
      setUploading(0);
    }
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id || !idRef.current) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    const before = items;
    const next = arrayMove(items, from, to).map((m, i) => ({ ...m, position: i }));
    update(next);
    const res = await reorderListingMedia({ listingId: idRef.current, orderedIds: next.map((m) => m.id) });
    if (!res.ok) {
      update(before);
      toast.error(res.error);
    }
  }

  async function makeCover(m: ListingMediaItem) {
    if (!idRef.current) return;
    const before = items;
    update(items.map((x) => ({ ...x, isCover: x.id === m.id })));
    const res = await setCoverMedia({ listingId: idRef.current, listingMediaId: m.id });
    if (!res.ok) {
      update(before);
      toast.error(res.error);
    } else toast.success('Cover photo set');
  }

  async function tag(m: ListingMediaItem, roomTag: RoomTag | null) {
    if (!idRef.current) return;
    const before = items;
    update(items.map((x) => (x.id === m.id ? { ...x, roomTag, role: roomTag === 'floor_plan' ? 'floor_plan' : 'photo' } : x)));
    const res = await setMediaRoomTag({ listingId: idRef.current, listingMediaId: m.id, roomTag });
    if (!res.ok) {
      update(before);
      toast.error(res.error);
    }
  }

  async function remove(m: ListingMediaItem) {
    const listing = idRef.current;
    if (!listing) return;
    const before = items;
    update(items.filter((x) => x.id !== m.id));
    const res = await removeListingMedia({ listingId: listing, listingMediaId: m.id });
    if (!res.ok) {
      update(before);
      toast.error(res.error);
      return;
    }
    update(res.data.media);
    toast('Photo removed', {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          const r = await removeListingMedia({ listingId: listing, listingMediaId: m.id, restore: m.id });
          if (r.ok) {
            const restored = await reorderListingMedia({ listingId: listing, orderedIds: before.map((x) => x.id) });
            update(restored.ok ? restored.data.media : r.data.media);
          } else toast.error(r.error);
        },
      },
    });
  }

  return (
    <div className="flex flex-col gap-4" data-testid="media-manager">
      <div
        role="button"
        tabIndex={0}
        aria-label="Add photos: drop files here or press Enter to choose"
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!disabled) void upload(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          'flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border bg-neutral-25 p-4 text-center transition-colors duration-(--duration-fast) hover:border-primary focus-visible:outline-2 focus-visible:outline-ring dark:bg-surface-raised',
          dragOver && 'border-primary bg-brand-50',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        {uploading ? <Loader2 className="size-6 animate-spin text-primary" aria-hidden /> : <ImagePlus className="size-6 text-primary" aria-hidden />}
        <p className="text-ui font-medium">{uploading ? `Uploading ${uploading} photo${uploading > 1 ? 's' : ''}` : 'Drop photos here or click to choose'}</p>
        <p className="text-caption text-fg-muted">JPG, PNG, WebP or HEIC. Location data is removed automatically.</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          className="sr-only"
          data-testid="photo-input"
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </div>
      <label className="flex items-center gap-2 text-ui-sm text-fg-muted">
        <input type="checkbox" checked={watermark} onChange={(e) => setWatermark(e.target.checked)} className="size-4 accent-[var(--color-brand-600)]" />
        Add the Pranjal watermark to website photos
      </label>

      {items.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onDragEnd(e)}>
          <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Photos, drag to reorder" data-testid="photo-grid">
              {items.map((m, i) => (
                <SortablePhoto key={m.id} item={m} index={i} onCover={makeCover} onTag={tag} onRemove={remove} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : null}

      <div className="rounded-md border border-border p-3" data-testid="readiness">
        <p className="mb-2 text-ui font-semibold">
          Photo readiness{' '}
          <span className={cn('text-ui-sm font-medium', readiness.ready ? 'text-success-text' : 'text-warning-text')}>
            {readiness.ready ? 'Ready for the website' : 'Needs more photos'}
          </span>
        </p>
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {READINESS_ITEMS.map((r) => {
            const ok = readiness.items[r.key];
            return (
              <li key={r.key} className="flex items-center gap-2 text-ui-sm">
                <span className={cn('flex size-4 items-center justify-center rounded-full', ok ? 'bg-success text-white' : 'border border-border')} aria-hidden>
                  {ok ? <Check className="size-3" /> : null}
                </span>
                <span className={ok ? 'text-fg' : 'text-fg-muted'}>{r.label}</span>
                <span className="sr-only">{ok ? 'done' : 'not done'}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function SortablePhoto({
  item, index, onCover, onTag, onRemove,
}: {
  item: ListingMediaItem;
  index: number;
  onCover: (m: ListingMediaItem) => void;
  onTag: (m: ListingMediaItem, t: RoomTag | null) => void;
  onRemove: (m: ListingMediaItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group relative overflow-hidden rounded-md border border-border bg-surface', isDragging && 'z-10 shadow-lg ring-2 ring-primary')}
      data-testid="photo-item"
      data-media-id={item.id}
      data-cover={item.isCover ? 'true' : 'false'}
    >
      <div className="relative aspect-[4/3]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.thumbUrl}
          alt={item.roomTag ? ROOM_TAG_LABEL[item.roomTag as RoomTag] : `Photo ${index + 1}`}
          className="size-full object-cover"
          style={item.blur ? { backgroundImage: `url(${item.blur})`, backgroundSize: 'cover' } : undefined}
          draggable={false}
        />
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Move photo ${index + 1}. Use arrow keys after pressing space.`}
          className="absolute top-1.5 left-1.5 flex size-8 cursor-grab items-center justify-center rounded-sm bg-white/90 text-fg shadow-sm max-md:size-11"
          data-testid="photo-handle"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        {item.isCover ? (
          <span className="absolute top-1.5 right-1.5 rounded-full bg-crimson-600 px-2 py-0.5 text-caption font-semibold text-white">Cover</span>
        ) : null}
        <span className="absolute bottom-1.5 left-1.5 rounded-sm bg-black/60 px-1.5 text-caption text-white tabular-nums">{index + 1}</span>
      </div>
      <div className="flex items-center gap-1 p-1.5">
        <select
          aria-label={`Room for photo ${index + 1}`}
          value={item.roomTag ?? ''}
          onChange={(e) => onTag(item, (e.target.value || null) as RoomTag | null)}
          className="h-8 min-w-0 flex-1 rounded-sm border border-border bg-surface px-1.5 text-ui-sm max-md:h-11"
          data-testid="room-tag"
        >
          <option value="">Room</option>
          {ROOM_TAGS.map((t) => (
            <option key={t} value={t}>
              {ROOM_TAG_LABEL[t]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={item.isCover ? 'Cover photo' : `Make photo ${index + 1} the cover`}
          aria-pressed={item.isCover}
          onClick={() => onCover(item)}
          data-testid="make-cover"
        >
          <Star className={cn('size-4', item.isCover && 'fill-crimson-600 text-crimson-600')} />
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove photo ${index + 1}`} onClick={() => onRemove(item)}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}
