'use client';
// The lead record: 3 columns on wide screens (contact and status | timeline | requirement and matches),
// tabs on narrow screens and inside the side panel. Keyboard: N note, T task, C call, W WhatsApp, L log call,
// V visit, E edit requirement, S change stage, Left/Right or K/J previous/next lead (order from the list).
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { hasModifier, isTypingTarget } from '@/lib/shortcuts/is-typing';
import { cn } from '@/lib/utils';
import { StagePicker } from '@/modules/pipelines/components/stage-picker';
import { Timeline } from '@/modules/timeline/components/timeline';
import { prefetchLead } from '../keys';
import { LEAD_ORDER_KEY, neighbours, readLeadOrder } from '../nav';
import type { LeadRecord } from '../types';
import { ContactCard, ScoreCard, SourceCard, StatusCard, TagsConsentCard, useRevealedPhone } from './left-column';
import { QuickActions, useQuickActions } from './quick-actions';
import { requirementFieldId } from './requirement-card';
import { RightColumn } from './right-column';
import { patchLead } from './use-lead';

export { LEAD_ORDER_KEY, readLeadOrder, neighbours };

const noopSubscribe = () => () => {};
const readOrderRaw = () => sessionStorage.getItem(LEAD_ORDER_KEY) ?? '';

const WIDE_QUERY = '(min-width: 1280px)';
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
/** True on xl screens. Server snapshot assumes wide so the page streams in its desktop layout. */
function useWide(): boolean {
  return React.useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => true);
}

const TEMP_VARIANT = { hot: 'danger', warm: 'warning', cold: 'info' } as const;

function StageControl({ lead }: { lead: LeadRecord }) {
  const qc = useQueryClient();
  const r = lead.requirement;
  return (
    <StagePicker
      variant="menu"
      lead={{
        id: lead.id,
        name: lead.contact.fullName,
        stageId: lead.stage.id,
        version: lead.version,
        intent: r.intent,
        segment: r.segment,
        propertyTypes: r.propertyTypes,
        bhkMin: r.bhkMin,
        bhkMax: r.bhkMax,
        budgetMaxPaise: r.budgetMaxPaise,
        rentMaxPaise: r.rentMaxPaise,
        microMarketIds: r.microMarketIds,
        nextFollowUpAt: lead.nextFollowUpAt,
        moveInBy: r.moveInBy,
        possession: r.possession,
        financing: r.financing,
        ownerUserId: lead.owner?.id ?? null,
        customFields: lead.customFields,
      }}
      pipeline={lead.pipelineFull}
      lostReasons={lead.lostReasons}
      microMarkets={lead.microMarkets}
      owners={lead.mentionUsers.map((u) => ({ id: u.id, name: u.fullName }))}
      onChange={(stageId) => {
        const s = lead.stages.find((x) => x.id === stageId) ?? lead.pipelineFull.stages.find((x) => x.id === stageId);
        if (s) patchLead(qc, lead.id, (rec) => ({ ...rec, stage: { id: s.id, name: s.name, category: s.category, color: s.color } }));
      }}
    />
  );
}

export function LeadRecordView({
  lead,
  layout = 'page',
  onNavigate,
  tasksSlot,
}: {
  lead: LeadRecord;
  layout?: 'page' | 'panel';
  /** Open another lead in place (panel: C1's open(id); page: LeadPageClient swaps the id from cache). */
  onNavigate?: (id: string) => void;
  tasksSlot?: React.ReactNode;
}) {
  const qc = useQueryClient();
  const wide = useWide();
  const threeCol = layout === 'page' && wide;
  const root = React.useRef<HTMLDivElement>(null);
  const phone = useRevealedPhone(lead);
  const qa = useQuickActions(lead, phone);
  const [tab, setTab] = React.useState('timeline');
  const orderRaw = React.useSyncExternalStore(noopSubscribe, readOrderRaw, () => null);
  const nav = React.useMemo(() => (orderRaw === null ? { prev: null, next: null } : neighbours(readLeadOrder(), lead.id)), [orderRaw, lead.id]);
  React.useEffect(() => {
    if (nav.prev) prefetchLead(qc, nav.prev);
    if (nav.next) prefetchLead(qc, nav.next);
  }, [qc, nav.prev, nav.next]);

  const go = React.useCallback(
    (id: string | null) => {
      if (!id) return;
      onNavigate?.(id);
    },
    [onNavigate],
  );

  const ref = React.useRef({ qa, go, nav, setTab });
  React.useEffect(() => {
    ref.current = { qa, go, nav, setTab };
  }, [qa, go, nav]);

  React.useEffect(() => {
    let leaderAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || hasModifier(e) || isTypingTarget(e.target)) return;
      // Leave G/C sequences ("g l", "c t") to the global layer.
      if (Date.now() - leaderAt < 1000) return;
      if (document.querySelector('[role="dialog"]:not([data-lead-record] *)') && layout === 'page') return;
      const { qa: a, go: g, nav: n, setTab: st } = ref.current;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const run = (fn: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      };
      switch (k) {
        case 'n': return run(() => { st('timeline'); requestAnimationFrame(a.note); });
        case 't': return run(() => a.setDialog('task'));
        case 'c': return run(() => void a.call());
        case 'w': return run(() => void a.whatsapp());
        case 'l': return run(() => a.setDialog('call'));
        case 'v': return run(() => a.setDialog('visit'));
        case 'e': return run(() => { st('requirement'); requestAnimationFrame(() => document.getElementById(requirementFieldId(lead.id))?.focus()); });
        case 's': return run(() => root.current?.querySelector<HTMLButtonElement>('[data-testid="stage-picker"]')?.click());
        case 'ArrowLeft': case 'k': if (n.prev) run(() => g(n.prev)); return;
        case 'ArrowRight': case 'j': if (n.next) run(() => g(n.next)); return;
        case 'g': leaderAt = Date.now(); return;
        default:
      }
    };
    // Capture phase so record keys win over the global "C then key" leader.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lead.id, layout]);

  const header = (
    <header className="flex flex-wrap items-center gap-2 border-b border-neutral-100 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className={cn('truncate font-semibold', layout === 'page' ? 'text-lg' : 'text-base')} data-testid="lead-title">{lead.contact.fullName}</h1>
          <Badge variant={TEMP_VARIANT[lead.temperature]} className="capitalize">{lead.temperature}</Badge>
          {lead.reEngagedCount > 0 && <Badge variant="accent">Re-engaged</Badge>}
        </div>
        <p className="text-xs text-fg-muted">{lead.code} · {lead.pipeline.name}</p>
      </div>
      <StageControl lead={lead} />
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Previous lead (Left arrow)" disabled={!nav.prev} onClick={() => go(nav.prev)}><ChevronLeft aria-hidden /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Next lead (Right arrow)" disabled={!nav.next} onClick={() => go(nav.next)}><ChevronRight aria-hidden /></Button>
        {layout === 'panel' && (
          <Button asChild variant="ghost" size="icon-sm" aria-label="Open full record">
            <Link href={`/app/leads/${lead.id}`}><ExternalLink aria-hidden /></Link>
          </Button>
        )}
      </div>
    </header>
  );

  const left = (
    <>
      <QuickActions lead={lead} qa={qa} />
      <ContactCard lead={lead} phone={phone} />
      <StatusCard lead={lead} />
      <ScoreCard lead={lead} />
      <SourceCard lead={lead} />
      <TagsConsentCard lead={lead} />
    </>
  );
  const timeline = (
    <Timeline subject={{ type: 'lead', id: lead.id }} mentionUsers={lead.mentionUsers} me={lead.viewer} className="px-4 py-2" />
  );
  const right = <RightColumn lead={lead} tasksSlot={tasksSlot} />;

  return (
    <div ref={root} data-lead-record={lead.id} className="flex h-full min-h-0 flex-col bg-white" data-testid="lead-record">
      {header}
      {threeCol ? (
        <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)_360px]">
          <aside className="min-h-0 overflow-y-auto border-r border-neutral-100">{left}</aside>
          <main className="min-h-0 overflow-y-auto">{timeline}</main>
          <aside className="min-h-0 overflow-y-auto border-l border-neutral-100">{right}</aside>
        </div>
      ) : (
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-2 self-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="requirement">Requirement</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="min-h-0 flex-1 overflow-y-auto">{left}</TabsContent>
        <TabsContent value="timeline" className="min-h-0 flex-1 overflow-y-auto">
          <QuickActions lead={lead} qa={qa} />
          {timeline}
        </TabsContent>
        <TabsContent value="requirement" className="min-h-0 flex-1 overflow-y-auto">{right}</TabsContent>
      </Tabs>
      )}
    </div>
  );
}
