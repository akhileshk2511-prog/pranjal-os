'use client';
// Pipeline board: one column per stage, drag a card to move a lead. Moves are optimistic with a 6 s Undo
// (useStageMove). Other users' moves, new website leads and who is dragging what arrive over realtime.
// Columns with many cards are windowed (TanStack Virtual) so 600+ leads stay smooth.
import * as React from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Building2, CalendarClock, Footprints, Globe, Handshake, Inbox, Camera, MessageCircle, Megaphone, Phone,
  PhoneMissed, Search, Users, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { RealtimeEvent } from '@/integrations/realtime/types';
import { formatBhk, formatINRCompact, formatRelative, formatRent } from '@/lib/format';
import { spring } from '@/lib/motion';
import { usePresence, useRealtime } from '@/lib/realtime/client';
import { cn } from '@/lib/utils';
import { announceDrag, fetchBoard, fetchBoardCard, type LeadMovedEvent } from '../actions';
import type { StageFieldsPatch } from '../schema';
import { daysBetween, leadValuePaise, stageColor } from '../service';
import type { BoardCard, BoardData, StageDTO } from '../types';
import { useStageMove } from './use-stage-move';

/** Columns longer than this are windowed. Short columns keep layout animations. */
const VIRTUAL_AFTER = 40;
const CARD_ESTIMATE = 128;

interface PresenceMember { connectionId: string; userId: string; name: string; avatarUrl: string | null }
interface Dragger { name: string; at: number }

export interface PipelineBoardProps {
  initial: BoardData;
  pipelines: { id: string; name: string }[];
  orgId: string;
  me: { id: string; name: string };
  canEdit: boolean;
}

const RENT_INTENTS = new Set(['rent', 'lease', 'rent_out', 'lease_out']);

function cardValueLabel(c: BoardCard): string | null {
  if (RENT_INTENTS.has(c.intent) && c.rentMaxPaise) return formatRent(c.rentMaxPaise);
  if (c.valuePaise) return formatINRCompact(c.valuePaise);
  return null;
}

function requirementSummary(c: BoardCard): string {
  const parts: string[] = [];
  if (c.bhkMin || c.bhkMax) {
    parts.push(c.bhkMin && c.bhkMax && c.bhkMin !== c.bhkMax ? `${c.bhkMin} to ${formatBhk(c.bhkMax)}` : formatBhk(c.bhkMax ?? c.bhkMin));
  }
  if (c.localities.length) parts.push(c.localities.slice(0, 2).join(', ') + (c.localities.length > 2 ? ` +${c.localities.length - 2}` : ''));
  return parts.join(' in ') || (c.segment === 'commercial' ? 'Commercial requirement' : 'Requirement not captured');
}

const SOURCE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  website: Globe, whatsapp: MessageCircle, click_to_whatsapp: MessageCircle, instagram: Camera,
  inbound_call: Phone, missed_call: PhoneMissed, cold_list: Phone, walk_in: Footprints, referral: Users,
  co_broker: Handshake, channel_partner: Handshake, meta_lead_ads: Megaphone, google_ads: Megaphone,
  '99acres': Building2, magicbricks: Building2, housing: Building2, nobroker: Building2, square_yards: Building2,
};

const TEMP_DOT: Record<BoardCard['temperature'], string> = { hot: 'bg-danger', warm: 'bg-warning', cold: 'bg-info' };

function patchCard(c: BoardCard, patch: { stageId: string; fields?: StageFieldsPatch; version?: number }): BoardCard {
  const f = patch.fields ?? {};
  const customFields = {
    ...c.customFields,
    ...(f.tokenAmountPaise != null ? { tokenAmountPaise: f.tokenAmountPaise } : {}),
    ...(f.dealValuePaise != null ? { dealValuePaise: f.dealValuePaise } : {}),
  };
  const next: BoardCard = {
    ...c,
    stageId: patch.stageId,
    version: patch.version ?? c.version,
    stageEnteredAt: patch.stageId !== c.stageId ? new Date().toISOString() : c.stageEnteredAt,
    ...(f.budgetMaxPaise != null ? { budgetMaxPaise: f.budgetMaxPaise } : {}),
    ...(f.rentMaxPaise != null ? { rentMaxPaise: f.rentMaxPaise } : {}),
    ...(f.microMarketIds ? { microMarketIds: f.microMarketIds } : {}),
    ...(f.bhkMin != null ? { bhkMin: f.bhkMin } : {}),
    ...(f.bhkMax != null ? { bhkMax: f.bhkMax } : {}),
    ...(f.nextFollowUpAt ? { nextFollowUpAt: f.nextFollowUpAt } : {}),
    ...(f.moveInBy ? { moveInBy: f.moveInBy } : {}),
    ...(f.possession ? { possession: f.possession } : {}),
    ...(f.financing ? { financing: f.financing } : {}),
    ...(f.ownerUserId ? { ownerUserId: f.ownerUserId } : {}),
    customFields,
  };
  next.valuePaise = leadValuePaise(next);
  return next;
}

export function PipelineBoard({ initial, pipelines, orgId, me, canEdit }: PipelineBoardProps) {
  const [data, setData] = React.useState<BoardData>(initial);
  const [cards, setCards] = React.useState<BoardCard[]>(initial.cards);
  const [switching, setSwitching] = React.useState(false);
  const cache = React.useRef(new Map<string, BoardData>([[initial.pipeline.id, initial]]));
  const pipeline = data.pipeline;
  const stages = React.useMemo(() => pipeline.stages.filter((s) => s.isActive), [pipeline.stages]);

  // Filters
  const [q, setQ] = React.useState('');
  const [owner, setOwner] = React.useState('');
  const [source, setSource] = React.useState('');
  const [market, setMarket] = React.useState('');
  const [temps, setTemps] = React.useState<Set<BoardCard['temperature']>>(new Set());
  const deferredQ = React.useDeferredValue(q.trim().toLowerCase());
  const filtering = !!(deferredQ || owner || source || market || temps.size);

  // Fresh cards (realtime inserts) get a highlight for a few seconds.
  const [fresh, setFresh] = React.useState<Set<string>>(new Set());
  const markFresh = React.useCallback((id: string) => {
    setFresh((s) => new Set(s).add(id));
    setTimeout(() => setFresh((s) => { const n = new Set(s); n.delete(id); return n; }), 4000);
  }, []);

  const apply = React.useCallback((leadId: string, patch: { stageId: string; fields?: StageFieldsPatch; version?: number }) => {
    setCards((prev) => {
      const i = prev.findIndex((c) => c.id === leadId);
      if (i < 0) return prev;
      const moved = patchCard(prev[i]!, patch);
      if (moved.stageId === prev[i]!.stageId) return prev.map((c, j) => (j === i ? moved : c));
      // A moved card goes to the top of its new column.
      return [moved, ...prev.slice(0, i), ...prev.slice(i + 1)];
    });
  }, []);

  const { move, dialog } = useStageMove({
    stages: pipeline.stages,
    lostReasons: data.lostReasons,
    microMarkets: data.microMarkets,
    owners: data.owners,
    dealType: pipeline.dealType,
    apply,
  });

  // Switch pipelines without a navigation: cached boards show instantly, then refresh in the background.
  const switchTo = React.useCallback(async (id: string) => {
    if (id === pipeline.id) return;
    const url = new URL(window.location.href);
    url.searchParams.set('p', id);
    window.history.replaceState(null, '', url);
    const hit = cache.current.get(id);
    if (hit) {
      setData(hit);
      setCards(hit.cards);
    } else setSwitching(true);
    const fresh = await fetchBoard(id);
    setSwitching(false);
    if (!fresh) return;
    cache.current.set(id, fresh);
    setData(fresh);
    setCards(fresh.cards);
  }, [pipeline.id]);

  // Keep the cache current so switching back shows the latest state.
  React.useEffect(() => {
    cache.current.set(pipeline.id, { ...data, cards });
  }, [pipeline.id, data, cards]);

  const upsertTop = React.useCallback((c: BoardCard) => {
    setCards((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
    markFresh(c.id);
  }, [markFresh]);

  const cardsRef = React.useRef(cards);
  React.useEffect(() => {
    cardsRef.current = cards;
  });

  // Realtime: moves on this board.
  const [draggers, setDraggers] = React.useState<Map<string, Dragger>>(new Map());
  const boardTopic = `org:${orgId}:board:${pipeline.id}` as const;
  useRealtime(boardTopic, (e: RealtimeEvent) => {
    if (e.event === 'lead.moved') {
      const ev = e.data as LeadMovedEvent;
      // Our own moves are already applied here; other tabs of ours still sync, without a toast.
      const mine = ev.by.id === me.id;
      setDraggers((m) => { if (!m.has(ev.leadId)) return m; const n = new Map(m); n.delete(ev.leadId); return n; });
      if (!cardsRef.current.some((c) => c.id === ev.leadId)) {
        // A card we did not have (newly in scope): fetch it.
        void fetchBoardCard(ev.leadId).then((c) => c && c.pipelineId === pipeline.id && upsertTop(c));
        return;
      }
      setCards((prev) => {
        const i = prev.findIndex((c) => c.id === ev.leadId);
        if (i < 0) return prev;
        const cur = prev[i]!;
        if (cur.version >= ev.version) return prev;
        const moved = { ...cur, stageId: ev.toStageId, version: ev.version, stageEnteredAt: cur.stageId !== ev.toStageId ? new Date().toISOString() : cur.stageEnteredAt };
        return [moved, ...prev.slice(0, i), ...prev.slice(i + 1)];
      });
      if (!mine && ev.fromStageId !== ev.toStageId) {
        toast(`${ev.by.name} moved ${ev.name} to ${ev.toStageName}`, { id: `move-${ev.leadId}-${ev.version}` });
        markFresh(ev.leadId);
      }
    } else if (e.event === 'card.dragging') {
      const d = e.data as { leadId: string | null; by: { id: string; name: string } };
      if (d.by.id === me.id) return;
      setDraggers((m) => {
        const n = new Map(m);
        for (const [k, v] of n) if (v.name === d.by.name) n.delete(k);
        if (d.leadId) n.set(d.leadId, { name: d.by.name, at: Date.now() });
        return n;
      });
    }
  });

  // Stale drag markers clear after 15 s (a tab closed mid-drag).
  React.useEffect(() => {
    if (!draggers.size) return;
    const t = setInterval(() => {
      setDraggers((m) => {
        const now = Date.now();
        const n = new Map([...m].filter(([, v]) => now - v.at < 15_000));
        return n.size === m.size ? m : n;
      });
    }, 3000);
    return () => clearInterval(t);
  }, [draggers.size]);

  // Realtime: new or re-engaged leads anywhere in the org (website form, portals, WhatsApp).
  useRealtime(`org:${orgId}:leads`, (e: RealtimeEvent) => {
    if (e.event !== 'lead.created' && e.event !== 'lead.reengaged') return;
    const d = e.data as { leadId: string; name?: string; source?: string };
    void fetchBoardCard(d.leadId).then((c) => {
      if (!c || c.pipelineId !== pipeline.id) return;
      upsertTop(c);
      if (e.event === 'lead.created') toast(`New lead: ${c.name}`, { description: c.sourceName, id: `new-${c.id}` });
    });
  });

  // Presence: who else is looking at this board.
  const [members, setMembers] = React.useState<PresenceMember[]>([]);
  usePresence(`presence:board:${pipeline.id}`, (m) => setMembers(m as PresenceMember[]));
  const others = React.useMemo(() => {
    const seen = new Map<string, PresenceMember>();
    for (const m of members) if (m.userId !== me.id && !seen.has(m.userId)) seen.set(m.userId, m);
    return [...seen.values()];
  }, [members, me.id]);

  const visible = React.useMemo(() => {
    if (!filtering) return cards;
    return cards.filter((c) => {
      if (owner && (owner === '__none' ? c.ownerUserId : c.ownerUserId !== owner)) return false;
      if (source && c.sourceKey !== source) return false;
      if (market && !c.microMarketIds.includes(market)) return false;
      if (temps.size && !temps.has(c.temperature)) return false;
      if (deferredQ) {
        const hay = `${c.name} ${c.code} ${c.localities.join(' ')}`.toLowerCase();
        if (!hay.includes(deferredQ)) return false;
      }
      return true;
    });
  }, [cards, filtering, owner, source, market, temps, deferredQ]);

  const byStage = React.useMemo(() => {
    const m = new Map<string, BoardCard[]>(stages.map((s) => [s.id, []]));
    for (const c of visible) m.get(c.stageId)?.push(c);
    return m;
  }, [visible, stages]);

  // Drag and drop
  const dndId = React.useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const [dragging, setDragging] = React.useState<BoardCard | null>(null);
  const [overStage, setOverStage] = React.useState<string | null>(null);
  const onDragStart = (e: DragStartEvent) => {
    const c = cards.find((x) => x.id === e.active.id) ?? null;
    setDragging(c);
    if (c) void announceDrag(pipeline.id, c.id).catch(() => {});
  };
  const endDrag = () => {
    setDragging(null);
    setOverStage(null);
    void announceDrag(pipeline.id, null).catch(() => {});
  };
  const onDragOver = (e: DragOverEvent) => setOverStage((e.over?.id as string | undefined) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    const c = cards.find((x) => x.id === e.active.id);
    const to = stages.find((s) => s.id === e.over?.id);
    endDrag();
    if (c && to && to.id !== c.stageId) move(c, to);
  };

  const clearFilters = () => { setQ(''); setOwner(''); setSource(''); setMarket(''); setTemps(new Set()); };

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="pipeline-board" data-pipeline-id={pipeline.id}>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 md:px-6">
        <div role="tablist" aria-label="Pipeline" className="flex rounded-md border border-border bg-neutral-50 p-0.5 dark:bg-surface">
          {pipelines.map((p) => (
            <button
              key={p.id}
              role="tab"
              type="button"
              aria-selected={p.id === pipeline.id}
              data-testid={`pipeline-tab-${p.id}`}
              onClick={() => void switchTo(p.id)}
              className={cn(
                'rounded-sm px-3 py-1.5 text-ui font-medium text-fg-muted transition-colors',
                p.id === pipeline.id && 'bg-surface text-fg shadow-sm dark:bg-surface-raised',
              )}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="relative w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code, locality" className="h-9 pl-8" aria-label="Search leads" data-testid="board-search" />
        </div>
        <FilterSelect label="Owner" value={owner} onChange={setOwner} testId="filter-owner"
          options={[{ value: '__none', label: 'Unassigned' }, ...data.owners.map((o) => ({ value: o.id, label: o.id === me.id ? `${o.name} (me)` : o.name }))]} />
        <FilterSelect label="Source" value={source} onChange={setSource} testId="filter-source" options={data.sources.map((s) => ({ value: s.key, label: s.name }))} />
        <FilterSelect label="Micro-market" value={market} onChange={setMarket} testId="filter-market" options={data.microMarkets.map((m) => ({ value: m.id, label: m.name }))} />
        <div className="flex items-center gap-1" role="group" aria-label="Temperature">
          {(['hot', 'warm', 'cold'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={temps.has(t)}
              onClick={() => setTemps((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; })}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-2.5 text-caption font-medium capitalize text-fg-muted transition-colors',
                temps.has(t) && 'border-brand-500 bg-brand-50 text-fg dark:bg-surface-raised',
              )}
            >
              <span className={cn('size-2 rounded-full', TEMP_DOT[t])} aria-hidden />
              {t}
            </button>
          ))}
        </div>
        {filtering ? (
          <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-caption text-fg-muted hover:text-fg">
            <X className="size-3.5" aria-hidden /> Clear
          </button>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {switching ? <span className="text-caption text-fg-muted">Loading</span> : null}
          <PresenceStack members={others} />
        </div>
      </div>

      <DndContext id={dndId} sensors={sensors} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={endDrag}>
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-4 md:px-6" role="list" aria-label={`${pipeline.name} pipeline`}>
          {stages.map((s) => (
            <Column
              key={s.id}
              stage={s}
              cards={byStage.get(s.id) ?? []}
              dragging={dragging}
              isOver={overStage === s.id}
              draggers={draggers}
              fresh={fresh}
              canEdit={canEdit}
              limited={s.category !== 'open' && !filtering ? data.closedLimit : null}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {dragging ? <CardView card={dragging} overlay /> : null}
        </DragOverlay>
      </DndContext>
      {dialog}
    </div>
  );
}

function FilterSelect({ label, value, onChange, options, testId }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; testId: string;
}) {
  return (
    <select
      aria-label={label}
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-8 max-w-44 rounded-full border border-border bg-surface px-3 text-caption font-medium text-fg-muted focus-visible:outline-2 focus-visible:outline-ring',
        value && 'border-brand-500 bg-brand-50 text-fg dark:bg-surface-raised',
      )}
    >
      <option value="">{label}: all</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function PresenceStack({ members }: { members: PresenceMember[] }) {
  if (!members.length) return null;
  const shown = members.slice(0, 4);
  return (
    <div className="flex items-center" data-testid="board-presence" aria-label={`${members.length} other ${members.length === 1 ? 'person' : 'people'} viewing`}>
      <AnimatePresence initial={false}>
        {shown.map((m) => (
          <motion.div key={m.userId} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring.snappy} className="-ml-1.5 first:ml-0">
            <Tooltip>
              <TooltipTrigger asChild>
                <Avatar className="size-7 ring-2 ring-surface">
                  {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
                  <AvatarFallback className="text-[10px]">{initials(m.name)}</AvatarFallback>
                </Avatar>
              </TooltipTrigger>
              <TooltipContent>{m.name} is viewing</TooltipContent>
            </Tooltip>
          </motion.div>
        ))}
      </AnimatePresence>
      {members.length > shown.length ? <span className="ml-1 text-caption text-fg-muted">+{members.length - shown.length}</span> : null}
    </div>
  );
}

function Column({ stage, cards, dragging, isOver, draggers, fresh, canEdit, limited }: {
  stage: StageDTO; cards: BoardCard[]; dragging: BoardCard | null; isOver: boolean;
  draggers: Map<string, Dragger>; fresh: Set<string>; canEdit: boolean; limited: number | null;
}) {
  const { setNodeRef } = useDroppable({ id: stage.id, disabled: !canEdit });
  const sum = React.useMemo(() => cards.reduce((a, c) => a + (c.valuePaise || 0), 0), [cards]);
  const showPreview = isOver && dragging && dragging.stageId !== stage.id;
  const virtual = cards.length > VIRTUAL_AFTER;
  return (
    <section
      ref={setNodeRef}
      role="listitem"
      aria-label={`${stage.name}, ${cards.length} leads`}
      data-testid={`stage-column-${stage.key}`}
      data-stage-id={stage.id}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-md border border-border bg-neutral-50 transition-colors duration-(--duration-micro) dark:bg-surface',
        showPreview && 'border-brand-500 bg-brand-50 dark:bg-surface-raised',
      )}
    >
      <header className="flex items-start justify-between gap-2 px-3 pt-2.5 pb-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-ui font-semibold">
            <span className="size-2 shrink-0 rounded-full" style={{ background: stageColor(stage.color) }} aria-hidden />
            <span className="truncate">{stage.name}</span>
          </h3>
          <p className="mt-0.5 text-caption tabular-nums text-fg-muted" data-testid="stage-sum">{sum ? formatINRCompact(sum) : 'No value yet'} · {stage.probability}%</p>
        </div>
        <span className="rounded-full bg-surface px-2 py-0.5 text-caption font-medium tabular-nums text-fg-muted dark:bg-surface-raised" data-testid="stage-count">
          {cards.length}{limited && cards.length >= limited ? '+' : ''}
        </span>
      </header>
      {virtual ? (
        <VirtualList cards={cards} draggers={draggers} fresh={fresh} canEdit={canEdit} preview={showPreview ? dragging : null} />
      ) : (
        <div className="flex max-h-[calc(100dvh-14rem)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
          {showPreview ? <DropPreview card={dragging} /> : null}
          <AnimatePresence initial={false}>
            {cards.map((c) => (
              <DraggableCard key={c.id} card={c} dragger={draggers.get(c.id)} fresh={fresh.has(c.id)} canEdit={canEdit} animate />
            ))}
          </AnimatePresence>
          {!cards.length && !showPreview ? <p className="px-2 py-6 text-center text-caption text-fg-subtle">No leads here</p> : null}
        </div>
      )}
    </section>
  );
}

function VirtualList({ cards, draggers, fresh, canEdit, preview }: {
  cards: BoardCard[]; draggers: Map<string, Dragger>; fresh: Set<string>; canEdit: boolean; preview: BoardCard | null;
}) {
  const parent = React.useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: cards.length, getScrollElement: () => parent.current, estimateSize: () => CARD_ESTIMATE, overscan: 6, gap: 8, getItemKey: (i) => cards[i]!.id });
  return (
    <div ref={parent} className="max-h-[calc(100dvh-14rem)] min-h-24 overflow-y-auto px-2 pb-2" data-virtual="true">
      {preview ? <div className="mb-2"><DropPreview card={preview} /></div> : null}
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((it) => {
          const c = cards[it.index]!;
          return (
            <div key={it.key} data-index={it.index} ref={v.measureElement} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${it.start}px)` }}>
              <DraggableCard card={c} dragger={draggers.get(c.id)} fresh={fresh.has(c.id)} canEdit={canEdit} animate={false} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DropPreview({ card }: { card: BoardCard }) {
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 72 }}
      transition={spring.snappy}
      className="flex shrink-0 items-center justify-center rounded-md border-2 border-dashed border-brand-500/60 bg-surface/60 text-caption text-fg-muted"
      data-testid="drop-preview"
    >
      Drop {card.name} here
    </motion.div>
  );
}

function DraggableCard({ card, dragger, fresh, canEdit, animate }: {
  card: BoardCard; dragger: Dragger | undefined; fresh: boolean; canEdit: boolean; animate: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, disabled: !canEdit });
  const reduce = useReducedMotion();
  const body = (
    <div ref={setNodeRef} {...attributes} {...listeners} className={cn('touch-none outline-none', isDragging && 'opacity-30')}>
      <CardView card={card} dragger={dragger} fresh={fresh} />
    </div>
  );
  if (!animate) return body;
  return (
    <motion.div
      layout={reduce ? false : 'position'}
      layoutId={reduce ? undefined : `card-${card.id}`}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={spring.drag}
    >
      {body}
    </motion.div>
  );
}

export function CardView({ card, overlay, dragger, fresh }: { card: BoardCard; overlay?: boolean; dragger?: Dragger | undefined; fresh?: boolean }) {
  const Icon = SOURCE_ICON[card.sourceKey] ?? Inbox;
  const value = cardValueLabel(card);
  const days = daysBetween(card.stageEnteredAt, new Date());
  const href = `/app/leads/${card.id}`;
  return (
    <motion.article
      data-testid="lead-card"
      data-lead-id={card.id}
      data-lead-name={card.name}
      animate={overlay ? { rotate: 2, scale: 1.03 } : { rotate: 0, scale: 1 }}
      transition={spring.drag}
      className={cn(
        'group relative rounded-md border border-border bg-surface p-2.5 shadow-xs transition-shadow dark:bg-surface-raised',
        overlay && 'cursor-grabbing shadow-lg',
        !overlay && 'cursor-grab hover:shadow-sm',
        fresh && 'ring-2 ring-brand-500/60',
        dragger && 'ring-2 ring-warning/70',
      )}
    >
      {dragger ? (
        <span className="absolute -top-2 right-2 rounded-full bg-warning px-1.5 py-px text-[10px] font-medium text-white" data-testid="remote-dragging">
          {dragger.name.split(' ')[0]} is moving this
        </span>
      ) : null}
      <div className="flex items-start gap-2">
        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', TEMP_DOT[card.temperature])} title={`${card.temperature} lead`} aria-label={`${card.temperature} lead`} />
        <div className="min-w-0 flex-1">
          <a href={href} className="block truncate text-ui font-semibold text-fg hover:underline" onPointerDown={(e) => e.stopPropagation()} draggable={false}>
            {card.name}
          </a>
          <p className="truncate text-caption text-fg-muted">{requirementSummary(card)}</p>
        </div>
        {card.ownerName ? (
          <Avatar className="size-6 shrink-0" title={card.ownerName}>
            {card.ownerAvatarUrl ? <AvatarImage src={card.ownerAvatarUrl} alt="" /> : null}
            <AvatarFallback className="text-[10px]">{initials(card.ownerName)}</AvatarFallback>
          </Avatar>
        ) : (
          <span className="rounded-full border border-dashed border-border px-1.5 text-[10px] text-fg-subtle">Unassigned</span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 text-caption text-fg-muted">
        <Icon className="size-3.5 shrink-0" aria-label={card.sourceName} />
        {value ? <span className="font-medium tabular-nums text-fg">{value}</span> : null}
        <span className="ml-auto tabular-nums" title="Days in this stage">{days === 0 ? 'Today' : `${days}d`}</span>
      </div>
      {card.nextTaskTitle ? (
        <p className={cn('mt-1.5 flex items-center gap-1 truncate text-caption', card.nextTaskDueAt && new Date(card.nextTaskDueAt) < new Date() ? 'text-danger-text' : 'text-fg-muted')}>
          <CalendarClock className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{card.nextTaskTitle}</span>
          {card.nextTaskDueAt ? <span className="shrink-0">· {formatRelative(card.nextTaskDueAt)}</span> : null}
        </p>
      ) : null}
    </motion.article>
  );
}
