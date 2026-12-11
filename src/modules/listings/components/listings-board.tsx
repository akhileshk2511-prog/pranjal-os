'use client';
// Status board: one column per status. Drag a card (or focus it and use the status menu) to change status.
// The move is optimistic; a 6 s toast offers Undo, which reverts on the server.
import * as React from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { spring } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { changeListingStatus } from '../actions';
import { BOARD_COLUMNS, canTransition, isRental, STATUS_LABEL, statusFitsType, type ListingStatus } from '../constants';
import type { ListingRow } from '../types';
import { configLabel, PriceTag, Thumb } from './listing-ui';

const UNDO_MS = 6000;

export interface StatusMove {
  id: string;
  from: ListingStatus;
  to: ListingStatus;
  wasPublished: boolean;
}

/** Why a move is not allowed, or null when it is. Mirrors the server rules for instant feedback. */
export function moveBlocker(row: ListingRow, to: ListingStatus): string | null {
  if (row.status === to) return null;
  if (!row.canEdit) return 'You can only move your own listings';
  if (!canTransition(row.status, to)) return `${STATUS_LABEL[row.status]} listings cannot move to ${STATUS_LABEL[to]}`;
  if (!statusFitsType(to, row.listingType)) return isRental(row.listingType) ? 'Rentals close as Rented, not Sold' : 'Sale listings close as Sold, not Rented';
  return null;
}

/**
 * Runs a status change with optimistic update and an Undo toast.
 * `apply` patches local rows; it is called again with the reverse move on failure or undo.
 */
export async function runStatusMove(row: ListingRow, to: ListingStatus, apply: (id: string, status: ListingStatus, published?: boolean) => void) {
  const blocker = moveBlocker(row, to);
  if (blocker) {
    toast.error(blocker);
    return;
  }
  if (row.status === to) return;
  const from = row.status;
  const unpublishes = row.isPublished && ['draft', 'off_market', 'expired'].includes(to);
  apply(row.id, to, unpublishes ? false : row.isPublished);
  const res = await changeListingStatus({ id: row.id, status: to });
  if (!res.ok) {
    apply(row.id, from, row.isPublished);
    toast.error(res.error);
    return;
  }
  toast(`${row.code} moved to ${STATUS_LABEL[to]}${res.data.unpublished ? ', removed from website' : ''}`, {
    duration: UNDO_MS,
    action: {
      label: 'Undo',
      onClick: async () => {
        apply(row.id, from, row.isPublished);
        const undo = await changeListingStatus({ id: row.id, status: from, undo: { from: to, republish: res.data.unpublished } });
        if (!undo.ok) {
          apply(row.id, to, unpublishes ? false : row.isPublished);
          toast.error(undo.error);
        } else toast.success(`${row.code} back to ${STATUS_LABEL[from]}`);
      },
    },
  });
}

export function ListingsBoard({
  rows, onOpen, activeId, apply,
}: {
  rows: ListingRow[];
  onOpen: (row: ListingRow) => void;
  activeId: string | null;
  apply: (id: string, status: ListingStatus, published?: boolean) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const [dragging, setDragging] = React.useState<ListingRow | null>(null);
  const byStatus = React.useMemo(() => {
    const m = new Map<ListingStatus, ListingRow[]>(BOARD_COLUMNS.map((s) => [s, []]));
    for (const r of rows) m.get(r.status)?.push(r);
    return m;
  }, [rows]);

  const onDragStart = (e: DragStartEvent) => setDragging(rows.find((r) => r.id === e.active.id) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const row = rows.find((r) => r.id === e.active.id);
    const to = e.over?.id as ListingStatus | undefined;
    if (row && to && to !== row.status) void runStatusMove(row, to, apply);
  };

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex gap-3 overflow-x-auto pb-4" data-testid="listings-board" role="list" aria-label="Listings by status">
        {BOARD_COLUMNS.map((status) => (
          <Column
            key={status}
            status={status}
            rows={byStatus.get(status) ?? []}
            dragging={dragging}
            onOpen={onOpen}
            activeId={activeId}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{dragging ? <Card row={dragging} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({
  status, rows, dragging, onOpen, activeId,
}: { status: ListingStatus; rows: ListingRow[]; dragging: ListingRow | null; onOpen: (r: ListingRow) => void; activeId: string | null }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const allowed = dragging ? moveBlocker(dragging, status) === null : true;
  return (
    <section
      ref={setNodeRef}
      role="listitem"
      aria-label={`${STATUS_LABEL[status]}, ${rows.length}`}
      data-testid={`board-column-${status}`}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-md border border-border bg-neutral-50 transition-colors duration-(--duration-micro) dark:bg-surface',
        isOver && allowed && 'border-brand-500 bg-brand-50 dark:bg-surface-raised',
        dragging && !allowed && 'opacity-50',
      )}
    >
      <header className="flex items-center justify-between px-3 py-2.5">
        <h3 className="text-ui font-semibold">{STATUS_LABEL[status]}</h3>
        <span className="text-caption tabular-nums text-fg-muted">{rows.length}</span>
      </header>
      <div className="flex max-h-[calc(100dvh-16rem)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
        <AnimatePresence initial={false}>
          {rows.map((r) => (
            <DraggableCard key={r.id} row={r} onOpen={onOpen} active={activeId === r.id} />
          ))}
        </AnimatePresence>
        {rows.length === 0 ? <p className="px-1 py-4 text-center text-caption text-fg-subtle">Nothing here</p> : null}
      </div>
    </section>
  );
}

function DraggableCard({ row, onOpen, active }: { row: ListingRow; onOpen: (r: ListingRow) => void; active: boolean }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: row.id, disabled: !row.canEdit });
  const reduce = useReducedMotion();
  return (
    <motion.div
      layout={!reduce}
      layoutId={reduce ? undefined : `board-${row.id}`}
      initial={reduce ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: isDragging ? 0.35 : 1, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
      transition={spring.default}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        aria-roledescription="Draggable listing"
        aria-label={`${row.code}, ${row.title}. Press space to pick up, arrows to move, Enter to open.`}
        data-testid="board-card"
        data-listing-id={row.id}
        data-code={row.code}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onOpen(row);
          else listeners?.onKeyDown?.(e);
        }}
        onClick={() => onOpen(row)}
        className={cn(
          'press cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          active && 'ring-2 ring-brand-500',
        )}
      >
        <Card row={row} />
      </div>
    </motion.div>
  );
}

function Card({ row, overlay }: { row: ListingRow; overlay?: boolean }) {
  return (
    <article className={cn('flex gap-2.5 rounded-sm border border-border bg-surface p-2 shadow-xs', overlay && 'rotate-1 shadow-lg')}>
      <Thumb url={row.coverUrl} blur={row.coverBlur} alt="" className="size-14 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui-sm font-medium">{configLabel(row.propertyType, row.bhk)}{row.buildingName ? `, ${row.buildingName}` : ''}</p>
        <p className="truncate text-caption text-fg-muted">{row.microMarketName}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceTag type={row.listingType} pricePaise={row.pricePaise} rentPaise={row.rentPaiseMonthly} size="sm" />
          <span className="font-mono text-caption text-fg-subtle">{row.code}</span>
        </div>
      </div>
    </article>
  );
}
