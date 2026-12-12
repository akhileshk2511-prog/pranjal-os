'use client';
// Page builder (F12.2): palette, sortable outline, live preview of the real public renderer in a frame,
// block settings, autosave, publish with checks, schedule, versions and rollback.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarClock,
  Copy,
  ExternalLink,
  GripVertical,
  History,
  Laptop,
  Link2,
  Monitor,
  Plus,
  Settings2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Inspector, type FormOption } from '../../blocks/components/inspector';
import { BLOCK_TYPES, BLOCKS, blockSummary, defaultProps, newBlockId, publishWarnings, type Block, type BlockType } from '../../blocks/registry';
import { cancelSchedule, changePath, publishPage, restoreToDraft, rollbackPage, saveDraft, schedulePage, unpublishPage } from '../actions';
import type { PageForEdit } from '../queries';
import type { PageSeo } from '../schema';
import { statusBadge } from './pages-list';

type Device = 'desktop' | 'tablet' | 'mobile';
const DEVICE_WIDTH: Record<Device, string> = { desktop: '100%', tablet: '820px', mobile: '390px' };
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

function PaletteItem({ type, onAdd }: { type: BlockType; onAdd: (t: BlockType) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `palette:${type}` });
  const def = BLOCKS[type];
  return (
    <li>
      <div
        ref={setNodeRef}
        className={cn('flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5 text-ui-sm', isDragging && 'opacity-50')}
      >
        <span {...attributes} {...listeners} className="cursor-grab touch-none text-fg-muted" aria-label={`Drag ${def.label} into the page`}>
          <GripVertical className="size-4" aria-hidden />
        </span>
        <button type="button" className="flex-1 text-left" onClick={() => onAdd(type)} data-testid={`palette-${type}`} title={def.description}>
          {def.label}
          {def.interactive ? <span className="ml-1 text-caption text-fg-muted">(interactive)</span> : null}
        </button>
        <Plus className="size-3.5 text-fg-muted" aria-hidden />
      </div>
    </li>
  );
}

function OutlineRow({
  block,
  index,
  count,
  selected,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
}: {
  block: Block;
  index: number;
  count: number;
  selected: boolean;
  onSelect: () => void;
  onMove: (d: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('group rounded-md border bg-surface', selected ? 'border-primary ring-1 ring-primary' : 'border-border', isDragging && 'z-10 opacity-70 shadow-lg')}
      data-testid="outline-row"
      data-block-type={block.type}
    >
      <div className="flex items-center gap-1 px-1.5 py-1.5">
        <span {...attributes} {...listeners} className="cursor-grab touch-none p-1 text-fg-muted" aria-label={`Reorder ${BLOCKS[block.type].label}`}>
          <GripVertical className="size-4" aria-hidden />
        </span>
        <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-left" aria-pressed={selected}>
          <span className="block text-ui-sm font-medium">{BLOCKS[block.type].label}</span>
          <span className="block truncate text-caption text-fg-muted">{blockSummary(block)}</span>
        </button>
        <div className="flex opacity-60 group-hover:opacity-100 group-focus-within:opacity-100">
          <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp aria-hidden /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown aria-hidden /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Duplicate block" onClick={onDuplicate}><Copy aria-hidden /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Delete block" onClick={onDelete}><Trash2 aria-hidden /></Button>
        </div>
      </div>
    </li>
  );
}

function PageSettings({ title, seo, onTitle, onSeo }: { title: string; seo: PageSeo; onTitle: (v: string) => void; onSeo: (v: PageSeo) => void }) {
  const t = seo.title ?? '';
  const d = seo.description ?? '';
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-ui font-semibold">Page settings</h2>
        <p className="text-ui-sm text-fg-muted">Select a block to edit it. These settings apply to the whole page.</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="ps-title" className="text-ui-sm">Page name (admin only)</Label>
        <Input id="ps-title" value={title} maxLength={140} onChange={(e) => onTitle(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="ps-seo-title" className="text-ui-sm">Search title</Label>
        <Input id="ps-seo-title" value={t} maxLength={70} onChange={(e) => onSeo({ ...seo, title: e.target.value })} />
        <p className={cn('text-caption', t.length > 60 ? 'text-warning-text' : 'text-fg-muted')}>{t.length} of 60 characters shown in Google</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="ps-seo-desc" className="text-ui-sm">Search description</Label>
        <Textarea id="ps-seo-desc" rows={3} value={d} maxLength={170} onChange={(e) => onSeo({ ...seo, description: e.target.value })} />
        <p className={cn('text-caption', d.length > 155 ? 'text-warning-text' : 'text-fg-muted')}>{d.length} of 155 characters</p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="ps-noindex" className="text-ui-sm">Hide from search engines</Label>
        <Switch id="ps-noindex" checked={Boolean(seo.noindex)} onCheckedChange={(c) => onSeo({ ...seo, noindex: c })} />
      </div>
    </div>
  );
}

export function Builder({ page, forms, canPublish }: { page: PageForEdit; forms: FormOption[]; canPublish: boolean }) {
  const router = useRouter();
  const [blocks, setBlocks] = React.useState<Block[]>(page.blocks);
  const [seo, setSeo] = React.useState<PageSeo>(page.seo);
  const [title, setTitle] = React.useState(page.title);
  const [path, setPath] = React.useState(page.path);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [save, setSave] = React.useState<SaveState>('saved');
  const [previewKey, setPreviewKey] = React.useState(0);
  const [device, setDevice] = React.useState<Device>('desktop');
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [versionsOpen, setVersionsOpen] = React.useState(false);
  const [pathOpen, setPathOpen] = React.useState(false);
  const [pathDraft, setPathDraft] = React.useState(page.path);
  const [scheduleAt, setScheduleAt] = React.useState('');
  const [pending, start] = React.useTransition();
  const frame = React.useRef<HTMLIFrameElement>(null);
  const first = React.useRef(true);
  const saveSeq = React.useRef(0);
  const savePromise = React.useRef<Promise<boolean> | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const doSave = React.useCallback(async (): Promise<boolean> => {
    const seq = ++saveSeq.current;
    setSave('saving');
    const r = await saveDraft({ id: page.id, title: title.trim() || page.title, blocks, seo });
    if (seq !== saveSeq.current) return r.ok;
    if (!r.ok) {
      setSave('error');
      toast.error(r.error);
      return false;
    }
    setSave('saved');
    setPreviewKey((k) => k + 1);
    return true;
  }, [blocks, seo, title, page.id, page.title]);

  // Autosave 600 ms after the last change.
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSave('dirty');
    const t = setTimeout(() => {
      savePromise.current = doSave();
    }, 600);
    return () => clearTimeout(t);
  }, [doSave]);

  // Preview frame: selection both ways.
  React.useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; id?: string };
      if (d?.type === 'cms:select' && d.id) setSelected(d.id);
      if (d?.type === 'cms:ready') frame.current?.contentWindow?.postMessage({ type: 'cms:highlight', id: selected }, window.location.origin);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [selected]);
  React.useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: 'cms:highlight', id: selected }, window.location.origin);
  }, [selected]);

  async function flush(): Promise<boolean> {
    if (save === 'dirty' || save === 'error') return doSave();
    if (save === 'saving' && savePromise.current) return savePromise.current;
    return true;
  }

  function addBlock(type: BlockType, at?: number) {
    const b: Block = { id: newBlockId(), type, props: defaultProps(type) };
    setBlocks((prev) => {
      const idx = at ?? (selected ? prev.findIndex((x) => x.id === selected) + 1 : prev.length);
      const next = [...prev];
      next.splice(idx < 0 ? prev.length : idx, 0, b);
      return next;
    });
    setSelected(b.id);
  }

  function onDragEnd(e: DragEndEvent) {
    const active = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    if (active.startsWith('palette:')) {
      const type = active.slice(8) as BlockType;
      const idx = over ? blocks.findIndex((b) => b.id === over) : -1;
      addBlock(type, idx >= 0 ? idx : blocks.length);
      return;
    }
    if (!over || active === over) return;
    setBlocks((prev) => arrayMove(prev, prev.findIndex((b) => b.id === active), prev.findIndex((b) => b.id === over)));
  }

  const selectedBlock = blocks.find((b) => b.id === selected) ?? null;
  const warnings = publishWarnings(blocks);

  function publish() {
    start(async () => {
      if (!(await flush())) return;
      const r = await publishPage({ id: page.id, note: note.trim() || undefined });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setPublishOpen(false);
      setNote('');
      toast.success(`Published version ${r.data.version}`, { action: { label: 'View', onClick: () => window.open(path, '_blank') } });
      router.refresh();
    });
  }

  function schedule() {
    start(async () => {
      if (!(await flush())) return;
      const at = new Date(scheduleAt);
      if (Number.isNaN(at.getTime())) {
        toast.error('Pick a date and time');
        return;
      }
      const r = await schedulePage({ id: page.id, at });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Scheduled for ${formatDate(at)}, ${formatTime(at)}`);
        router.refresh();
      }
    });
  }

  const saveLabel = save === 'saving' ? 'Saving' : save === 'dirty' ? 'Unsaved changes' : save === 'error' ? 'Not saved' : 'All changes saved';

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col" data-testid="builder">
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <Button asChild variant="ghost" size="icon-sm" aria-label="Back to pages">
          <Link href="/app/cms/pages"><ArrowLeft aria-hidden /></Link>
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-ui font-semibold">{title || 'Untitled page'}</h1>
          <button type="button" onClick={() => setPathOpen(true)} className="flex items-center gap-1 text-caption text-fg-muted hover:text-primary" data-testid="page-path">
            <Link2 className="size-3" aria-hidden /> {path}
          </button>
        </div>
        <div className="ml-2">{statusBadge(page)}</div>
        <span className={cn('ml-2 text-caption', save === 'error' ? 'text-danger-text' : 'text-fg-muted')} role="status" aria-live="polite" data-testid="save-state">
          {saveLabel}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-2 flex rounded-md border border-border p-0.5" role="group" aria-label="Preview size">
            {(
              [
                ['desktop', Monitor, 'Desktop'],
                ['tablet', Laptop, 'Tablet'],
                ['mobile', Smartphone, 'Mobile'],
              ] as const
            ).map(([d, Icon, label]) => (
              <Button key={d} variant={device === d ? 'subtle' : 'ghost'} size="icon-sm" aria-label={`${label} preview`} aria-pressed={device === d} onClick={() => setDevice(d)}>
                <Icon aria-hidden />
              </Button>
            ))}
          </div>
          {page.isLive ? (
            <Button asChild variant="ghost" size="sm">
              <a href={path} target="_blank" rel="noopener"><ExternalLink aria-hidden /> View live</a>
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => setVersionsOpen(true)} data-testid="open-versions">
            <History aria-hidden /> Versions
          </Button>
          {canPublish ? (
            <>
              {page.status === 'scheduled' && page.scheduledAt ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    start(async () => {
                      const r = await cancelSchedule({ id: page.id });
                      if (r.ok) router.refresh();
                      else toast.error(r.error);
                    })
                  }
                >
                  <CalendarClock aria-hidden /> {formatDate(page.scheduledAt)}, {formatTime(page.scheduledAt)}. Cancel
                </Button>
              ) : (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="secondary" size="sm" data-testid="open-schedule">
                      <CalendarClock aria-hidden /> Schedule
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="sched-at">Publish on</Label>
                      <Input id="sched-at" type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
                      <p className="text-caption text-fg-muted">Times are India time. The page goes live within a minute of this time.</p>
                      <Button size="sm" onClick={schedule} disabled={pending || !scheduleAt} data-testid="confirm-schedule">Schedule</Button>
                    </div>
                  </PopoverContent>
                </Popover>
              )}
              <Button size="sm" onClick={() => setPublishOpen(true)} data-testid="open-publish" disabled={!blocks.length}>
                Publish
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_320px]">
          <aside className="min-h-0 overflow-y-auto border-r border-border bg-canvas p-3" aria-label="Blocks">
            <h2 className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">Add a block</h2>
            <ul className="flex flex-col gap-1">
              {BLOCK_TYPES.map((t) => <PaletteItem key={t} type={t} onAdd={(x) => addBlock(x)} />)}
            </ul>
            <h2 className="mb-2 mt-5 text-caption font-semibold uppercase tracking-wide text-fg-muted">On this page</h2>
            {blocks.length === 0 ? <p className="text-ui-sm text-fg-muted">Drag a block here or click one above.</p> : null}
            <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
              <ol className="flex flex-col gap-1" data-testid="outline">
                {blocks.map((b, i) => (
                  <OutlineRow
                    key={b.id}
                    block={b}
                    index={i}
                    count={blocks.length}
                    selected={selected === b.id}
                    onSelect={() => setSelected(selected === b.id ? null : b.id)}
                    onMove={(d) => setBlocks((prev) => arrayMove(prev, i, i + d))}
                    onDuplicate={() => {
                      const copy: Block = { ...b, id: newBlockId(), props: structuredClone(b.props) };
                      setBlocks((prev) => [...prev.slice(0, i + 1), copy, ...prev.slice(i + 1)]);
                      setSelected(copy.id);
                    }}
                    onDelete={() => {
                      setBlocks((prev) => prev.filter((x) => x.id !== b.id));
                      if (selected === b.id) setSelected(null);
                    }}
                  />
                ))}
              </ol>
            </SortableContext>
          </aside>

          <section className="flex min-h-0 flex-col items-center overflow-auto bg-neutral-100 p-3 dark:bg-surface-raised" aria-label="Preview">
            <iframe
              ref={frame}
              key={previewKey}
              title="Page preview"
              src={`/cms-preview/${page.id}?v=${previewKey}`}
              className="h-full min-h-[600px] rounded-md border border-border bg-white shadow-sm transition-[width] duration-200"
              style={{ width: DEVICE_WIDTH[device], maxWidth: '100%' }}
              data-testid="preview-frame"
            />
          </section>

          <aside className="min-h-0 overflow-y-auto border-l border-border bg-surface p-4" aria-label="Settings">
            {selectedBlock ? (
              <>
                <Inspector block={selectedBlock} forms={forms} onChange={(props) => setBlocks((prev) => prev.map((b) => (b.id === selectedBlock.id ? { ...b, props } : b)))} />
                <Button variant="ghost" size="sm" className="mt-4" onClick={() => setSelected(null)}>
                  <Settings2 aria-hidden /> Page settings
                </Button>
              </>
            ) : (
              <PageSettings title={title} seo={seo} onTitle={setTitle} onSeo={setSeo} />
            )}
          </aside>
        </div>
      </DndContext>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish {path}</DialogTitle>
            <DialogDescription>
              {page.isLive ? 'Visitors will see this version straight away. The current live version stays in the history.' : 'The page goes live straight away.'}
            </DialogDescription>
          </DialogHeader>
          {warnings.length ? (
            <ul className="flex flex-col gap-1 rounded-md bg-warning/10 p-3 text-ui-sm text-warning-text" data-testid="publish-warnings">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor="pub-note">What changed (optional)</Label>
            <Input id="pub-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="New offer text" />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setPublishOpen(false)}>Cancel</Button>
            <Button onClick={publish} disabled={pending} data-testid="confirm-publish">
              {pending ? 'Publishing' : warnings.length ? 'Publish anyway' : 'Publish now'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pathOpen} onOpenChange={setPathOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Web address</DialogTitle>
            <DialogDescription>
              {page.isLive ? 'This page is live. Moving it takes effect now, and the old address will redirect to the new one.' : 'The page is not live yet, so you can change this freely.'}
            </DialogDescription>
          </DialogHeader>
          <Input value={pathDraft} onChange={(e) => setPathDraft(e.target.value)} aria-label="Path" />
          <DialogFooter>
            <Button variant="secondary" onClick={() => setPathOpen(false)}>Cancel</Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await changePath({ id: page.id, path: pathDraft });
                  if (!r.ok) {
                    toast.error(r.fieldErrors?.path?.[0] ?? r.error);
                    return;
                  }
                  setPath(r.data.path);
                  setPathDraft(r.data.path);
                  setPathOpen(false);
                  toast.success(r.data.redirected ? 'Moved. The old address now redirects here' : 'Address updated');
                  router.refresh();
                })
              }
            >
              Save address
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={versionsOpen} onOpenChange={setVersionsOpen}>
        <SheetContent side="right" className="w-full max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Versions</SheetTitle>
            <SheetDescription>Every publish is kept. Roll back makes an older version live again as a new version.</SheetDescription>
          </SheetHeader>
          <ol className="mt-4 flex flex-col gap-2 px-4 pb-6" data-testid="versions">
            {page.versions.length === 0 ? <li className="text-ui-sm text-fg-muted">Nothing published yet.</li> : null}
            {page.versions.map((v) => (
              <li key={v.id} className="rounded-md border border-border p-3" data-testid="version-row">
                <div className="flex items-center gap-2">
                  <span className="font-medium">Version {v.version}</span>
                  {v.isLive ? <Badge variant="success">Live</Badge> : null}
                </div>
                <p className="text-caption text-fg-muted">
                  {formatDate(v.createdAt)}, {formatTime(v.createdAt)}
                  {v.by ? ` by ${v.by}` : ''}
                </p>
                {v.note ? <p className="mt-1 text-ui-sm">{v.note}</p> : null}
                <div className="mt-2 flex gap-2">
                  {canPublish && !v.isLive ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      data-testid={`rollback-${v.version}`}
                      onClick={() =>
                        start(async () => {
                          const r = await rollbackPage({ id: page.id, versionId: v.id });
                          if (!r.ok) {
                            toast.error(r.error);
                            return;
                          }
                          toast.success(`Version ${v.version} is live again (saved as version ${r.data.version})`);
                          setVersionsOpen(false);
                          window.location.reload();
                        })
                      }
                    >
                      Roll back to this
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await restoreToDraft({ id: page.id, versionId: v.id });
                        if (!r.ok) {
                          toast.error(r.error);
                          return;
                        }
                        first.current = true;
                        setBlocks(r.data.blocks);
                        setSeo(r.data.seo);
                        setPreviewKey((k) => k + 1);
                        setVersionsOpen(false);
                        toast.success(`Version ${v.version} copied into the draft. Publish when ready`);
                      })
                    }
                  >
                    Copy into draft
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          {canPublish && page.isLive ? (
            <div className="border-t border-border px-4 py-4">
              <Button
                variant="danger"
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    if (!window.confirm('Take this page off the website? Visitors will see "page not found".')) return;
                    const r = await unpublishPage({ id: page.id });
                    if (r.ok) {
                      toast.success('Page taken offline');
                      setVersionsOpen(false);
                      router.refresh();
                    } else toast.error(r.error);
                  })
                }
              >
                Unpublish
              </Button>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
