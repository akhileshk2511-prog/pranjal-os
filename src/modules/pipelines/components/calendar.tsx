'use client';
// Calendar of tasks, site visits and lead follow-ups. Month, week and day views.
// Drag an item to another day (month) or hour slot (week/day) to reschedule; the move is optimistic.
import * as React from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {
  addDays, addMonths, addWeeks, format, isSameDay, isSameMonth, isToday, startOfDay,
} from 'date-fns';
import { CalendarCheck, ChevronLeft, ChevronRight, ListTodo, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchCalendar, rescheduleItem } from '../actions';
import { rangeFor, type CalendarViewMode } from '../calendar-range';
import type { CalendarItem } from '../types';


const HOUR_START = 7;
const HOUR_END = 22;
const HOUR_PX = 48;

const KIND_META: Record<CalendarItem['kind'], { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }> = {
  task: { label: 'Task', cls: 'border-l-brand-500 bg-brand-50 dark:bg-surface-raised', Icon: ListTodo },
  visit: { label: 'Site visit', cls: 'border-l-success bg-success/10', Icon: MapPin },
  follow_up: { label: 'Follow-up', cls: 'border-l-warning bg-warning/10', Icon: CalendarCheck },
};

const rangeKey = (r: { from: Date; to: Date }, mine: boolean) => `${r.from.toISOString()}|${r.to.toISOString()}|${mine}`;

export function CalendarView({ initialItems, initialAnchor, initialView }: { initialItems: CalendarItem[]; initialAnchor: string; initialView: CalendarViewMode }) {
  const [view, setView] = React.useState<CalendarViewMode>(initialView);
  const [anchor, setAnchor] = React.useState(() => new Date(initialAnchor));
  const [mine, setMine] = React.useState(false);
  const [items, setItems] = React.useState<CalendarItem[]>(initialItems);
  const [loading, setLoading] = React.useState(false);
  const cache = React.useRef(new Map<string, CalendarItem[]>());
  const range = React.useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const firstLoad = React.useRef(true);

  React.useEffect(() => {
    const key = rangeKey(range, mine);
    // The first range was rendered on the server (in server time); refresh it quietly in the browser's zone.
    const quiet = firstLoad.current;
    firstLoad.current = false;
    let live = true;
    const hit = cache.current.get(key);
    if (hit) setItems(hit);
    else if (!quiet) setLoading(true);
    void fetchCalendar(range.from.toISOString(), range.to.toISOString(), mine).then((r) => {
      if (!live) return;
      cache.current.set(key, r);
      setItems(r);
      setLoading(false);
    });
    return () => { live = false; };
  }, [range, mine]);

  // Dates depend on the browser's time zone, so the grid renders only in the browser (no server/client mismatch).
  const mounted = React.useSyncExternalStore(noopSubscribe, () => true, () => false);
  const dndId = React.useId();

  const step = (dir: 1 | -1) => setAnchor((a) => (view === 'month' ? addMonths(a, dir) : view === 'week' ? addWeeks(a, dir) : addDays(a, dir)));

  // Drag to reschedule
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const [dragging, setDragging] = React.useState<CalendarItem | null>(null);
  const onDragStart = (e: DragStartEvent) => setDragging(items.find((i) => itemKey(i) === e.active.id) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const item = items.find((i) => itemKey(i) === e.active.id);
    const target = e.over?.id as string | undefined;
    if (!item || !target) return;
    const next = dropTime(item, target);
    if (!next || +next === +new Date(item.start)) return;
    void reschedule(item, next);
  };

  const patch = (key: string, start: string, end: string | null) => {
    setItems((prev) => prev.map((i) => (itemKey(i) === key ? { ...i, start, end } : i)));
    cache.current.clear();
  };

  const reschedule = async (item: CalendarItem, at: Date) => {
    const key = itemKey(item);
    const dur = item.end ? +new Date(item.end) - +new Date(item.start) : 0;
    patch(key, at.toISOString(), item.end ? new Date(+at + dur).toISOString() : null);
    const res = await rescheduleItem({ kind: item.kind, id: item.id, start: at.toISOString() });
    if (!res.ok) {
      patch(key, item.start, item.end);
      toast.error(res.error);
      return;
    }
    toast(`${item.title} moved to ${format(at, 'EEE d MMM')}, ${formatTime(at)}`, {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          patch(key, item.start, item.end);
          const u = await rescheduleItem({ kind: item.kind, id: item.id, start: item.start });
          if (!u.ok) toast.error(u.error);
        },
      },
    });
  };

  const title = view === 'month' ? format(anchor, 'MMMM yyyy') : view === 'week'
    ? `${format(range.from, 'd MMM')} to ${format(addDays(range.to, -1), 'd MMM yyyy')}`
    : format(anchor, 'EEEE d MMMM yyyy');

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 md:px-6" data-testid="calendar">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="icon-sm" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft /></Button>
          <Button variant="secondary" size="sm" onClick={() => setAnchor(new Date())}>Today</Button>
          <Button variant="secondary" size="icon-sm" onClick={() => step(1)} aria-label="Next"><ChevronRight /></Button>
        </div>
        <h2 className="text-h4 font-semibold" data-testid="calendar-title" suppressHydrationWarning>{mounted ? title : ''}</h2>
        {loading ? <span className="text-caption text-fg-muted">Loading</span> : null}
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-caption text-fg-muted">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine
          </label>
          <div role="tablist" aria-label="Calendar view" className="flex rounded-md border border-border bg-neutral-50 p-0.5 dark:bg-surface">
            {(['month', 'week', 'day'] as const).map((v) => (
              <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => setView(v)}
                className={cn('rounded-sm px-3 py-1 text-ui font-medium capitalize text-fg-muted', view === v && 'bg-surface text-fg shadow-sm dark:bg-surface-raised')}>
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>
      {!mounted ? <div className="min-h-0 flex-1 animate-pulse rounded-md border border-border bg-neutral-50 dark:bg-surface" aria-busy="true" /> : (
      <DndContext id={dndId} sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        {view === 'month' ? (
          <MonthGrid anchor={anchor} range={range} items={items} onPickDay={(d) => { setAnchor(d); setView('day'); }} />
        ) : (
          <TimeGrid days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(range.from, i)) : [startOfDay(anchor)]} items={items} />
        )}
        <DragOverlay dropAnimation={null}>{dragging ? <Chip item={dragging} overlay /> : null}</DragOverlay>
      </DndContext>
      )}
    </div>
  );
}

const noopSubscribe = () => () => {};
const itemKey = (i: CalendarItem) => `${i.kind}:${i.id}`;

/** Target id "day:2026-12-14" keeps the time of day; "slot:2026-12-14:15" sets the hour and keeps minutes. */
function dropTime(item: CalendarItem, target: string): Date | null {
  const cur = new Date(item.start);
  const [kind, ymd, hh] = target.split(':') as [string, string, string | undefined];
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  if (kind === 'day') return new Date(y, m - 1, d, cur.getHours(), cur.getMinutes());
  if (kind === 'slot' && hh) return new Date(y, m - 1, d, Number(hh), cur.getMinutes());
  return null;
}

function MonthGrid({ anchor, range, items, onPickDay }: { anchor: Date; range: { from: Date; to: Date }; items: CalendarItem[]; onPickDay: (d: Date) => void }) {
  const days: Date[] = [];
  for (let d = range.from; d < range.to; d = addDays(d, 1)) days.push(d);
  const byDay = React.useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const i of items) {
      const k = format(new Date(i.start), 'yyyy-MM-dd');
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    for (const list of m.values()) list.sort((a, b) => +new Date(a.start) - +new Date(b.start));
    return m;
  }, [items]);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-7 overflow-hidden rounded-md border border-border" data-testid="calendar-month">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
        <div key={d} className="border-b border-border bg-neutral-50 px-2 py-1.5 text-caption font-medium text-fg-muted dark:bg-surface">{d}</div>
      ))}
      {days.map((d) => {
        const k = format(d, 'yyyy-MM-dd');
        return <DayCell key={k} ymd={k} date={d} dim={!isSameMonth(d, anchor)} items={byDay.get(k) ?? []} onPick={() => onPickDay(d)} />;
      })}
    </div>
  );
}

function DayCell({ ymd, date, dim, items, onPick }: { ymd: string; date: Date; dim: boolean; items: CalendarItem[]; onPick: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${ymd}` });
  const shown = items.slice(0, 3);
  return (
    <div ref={setNodeRef} data-testid={`day-${ymd}`} className={cn('min-h-24 border-r border-b border-border p-1 [&:nth-child(7n)]:border-r-0', dim && 'bg-neutral-50/60 dark:bg-surface/50', isOver && 'bg-brand-50 dark:bg-surface-raised')}>
      <button type="button" onClick={onPick} className={cn('mb-1 inline-flex size-6 items-center justify-center rounded-full text-caption tabular-nums', isToday(date) ? 'bg-primary font-semibold text-white' : dim ? 'text-fg-subtle' : 'text-fg')}>
        {format(date, 'd')}
      </button>
      <div className="flex flex-col gap-0.5">
        {shown.map((i) => <DraggableChip key={itemKey(i)} item={i} compact />)}
        {items.length > shown.length ? <button type="button" onClick={onPick} className="text-left text-caption text-fg-muted hover:text-fg">+{items.length - shown.length} more</button> : null}
      </div>
    </div>
  );
}

function TimeGrid({ days, items }: { days: Date[]; items: CalendarItem[] }) {
  const hours = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i);
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const h = new Date().getHours();
    scroller.current?.scrollTo({ top: Math.max(0, (h - HOUR_START - 1) * HOUR_PX) });
  }, []);
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-md border border-border" data-testid="calendar-timegrid">
      <div className="sticky top-0 z-10 grid border-b border-border bg-neutral-50 dark:bg-surface" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
        <div />
        {days.map((d) => (
          <div key={+d} className={cn('px-2 py-1.5 text-caption font-medium', isToday(d) ? 'text-primary' : 'text-fg-muted')}>{format(d, 'EEE d MMM')}</div>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
        <div>
          {hours.map((h) => (
            <div key={h} style={{ height: HOUR_PX }} className="pr-1 text-right text-[10px] text-fg-subtle">{format(new Date(2000, 0, 1, h), 'h a')}</div>
          ))}
        </div>
        {days.map((d) => (
          <DayColumn key={+d} day={d} hours={hours} items={items.filter((i) => isSameDay(new Date(i.start), d))} />
        ))}
      </div>
    </div>
  );
}

function DayColumn({ day, hours, items }: { day: Date; hours: number[]; items: CalendarItem[] }) {
  const ymd = format(day, 'yyyy-MM-dd');
  return (
    <div className="relative border-l border-border">
      {hours.map((h) => <Slot key={h} id={`slot:${ymd}:${h}`} />)}
      {items.map((i) => {
        const s = new Date(i.start);
        const mins = (s.getHours() - HOUR_START) * 60 + s.getMinutes();
        const clamped = Math.min(Math.max(mins, 0), (HOUR_END - HOUR_START) * 60 - 30);
        const len = i.end ? Math.max(30, (+new Date(i.end) - +s) / 60000) : 30;
        return (
          <div key={itemKey(i)} className="absolute right-1 left-1" style={{ top: (clamped / 60) * HOUR_PX, height: (len / 60) * HOUR_PX - 2 }}>
            <DraggableChip item={i} />
          </div>
        );
      })}
    </div>
  );
}

function Slot({ id }: { id: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} style={{ height: HOUR_PX }} className={cn('border-b border-border/60', isOver && 'bg-brand-50 dark:bg-surface-raised')} />;
}

function DraggableChip({ item, compact }: { item: CalendarItem; compact?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: itemKey(item), disabled: !item.editable });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={cn('h-full touch-none', isDragging && 'opacity-30')}>
      <Chip item={item} compact={compact} />
    </div>
  );
}

function Chip({ item, compact, overlay }: { item: CalendarItem; compact?: boolean | undefined; overlay?: boolean }) {
  const meta = KIND_META[item.kind];
  const done = item.status === 'done' || item.status === 'completed';
  return (
    <div
      data-testid="calendar-item"
      data-kind={item.kind}
      title={`${meta.label}: ${item.title}${item.assigneeName ? `, ${item.assigneeName}` : ''}`}
      className={cn(
        'h-full overflow-hidden rounded-sm border-l-2 px-1.5 py-0.5 text-caption',
        meta.cls,
        item.editable ? 'cursor-grab' : 'cursor-default',
        overlay && 'w-56 cursor-grabbing shadow-lg',
        done && 'opacity-60 line-through',
      )}
    >
      <div className="flex items-center gap-1 truncate">
        <meta.Icon className="size-3 shrink-0" aria-label={meta.label} />
        <span className="tabular-nums text-fg-muted">{formatTime(item.start)}</span>
        <span className="truncate font-medium text-fg">{item.title}</span>
      </div>
      {!compact && item.leadCode ? (
        <a href={item.leadId ? `/app/leads/${item.leadId}` : '#'} className="block truncate text-fg-muted hover:underline" onPointerDown={(e) => e.stopPropagation()}>
          {item.leadCode}{item.assigneeName ? ` · ${item.assigneeName}` : ''}
        </a>
      ) : null}
    </div>
  );
}
