'use client';
// Listings index: Table, Board and Map views (view kept in the URL), quick chips, detail panel.
// Keys: J and K move through rows (table), Enter opens, E edits the open listing.
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Columns3, Map as MapIcon, Plus, Rows3 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { ImportDialog } from '@/modules/imports/components';
import { DataTable, useDetailPanel, type DataColumn, type FilterDef } from '@/components/app/data';
import { ListingsMap } from '@/components/app/map';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatRelative } from '@/lib/format';
import { isTypingTarget } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { idlePrefetch } from '@/lib/pwa/idle';
import { deleteListing, restoreListing } from '../actions';
import {
  FURNISHING_LABEL, FURNISHINGS, LISTING_STATUSES, LISTING_TYPE_LABEL, LISTING_TYPES, PROPERTY_TYPE_LABEL, PROPERTY_TYPES,
  STATUS_LABEL, isRental, type ListingStatus,
} from '../constants';
import type { ListingRow } from '../types';
import dynamic from 'next/dynamic';
import { runStatusMove } from './status-move';
import { configLabel, PerSqft, PriceTag, StatusBadge, Thumb, TypeBadge } from './listing-ui';

// Loaded on demand so the table paints first: the board (dnd-kit, Motion) only in board view, and the detail
// panel (matches, visit booking) when a listing is opened. Both are prefetched when the browser is idle.
const loadBoard = () => import('./listings-board');
const loadPanel = () => import('./listing-panel');
const ListingsBoard = dynamic(() => loadBoard().then((m) => m.ListingsBoard), {
  loading: () => <div className="h-64 animate-pulse rounded-md bg-surface-2" aria-busy="true" />,
});
const ListingPanel = dynamic(() => loadPanel().then((m) => m.ListingPanel));

type View = 'table' | 'board' | 'map';
const VIEWS: { id: View; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'table', label: 'Table', icon: Rows3 },
  { id: 'board', label: 'Board', icon: Columns3 },
  { id: 'map', label: 'Map', icon: MapIcon },
];

type Chip = 'mine' | 'rent' | 'sale' | 'live' | 'drafts' | 'photos';
const CHIPS: { id: Chip; label: string; test: (r: ListingRow, me: string) => boolean }[] = [
  { id: 'mine', label: 'Mine', test: (r, me) => r.agentUserId === me },
  { id: 'rent', label: 'Rent', test: (r) => isRental(r.listingType) },
  { id: 'sale', label: 'Sale', test: (r) => !isRental(r.listingType) },
  { id: 'live', label: 'Available', test: (r) => r.status === 'available' },
  { id: 'drafts', label: 'Drafts', test: (r) => r.status === 'draft' },
  { id: 'photos', label: 'Needs photos', test: (r) => !r.photoReady && r.status !== 'draft' },
];

export function ListingsView({
  rows: initialRows, markets, agents, currentUserId, canCreate, canDelete,
}: {
  rows: ListingRow[];
  markets: { id: string; name: string }[];
  agents: { id: string; fullName: string }[];
  currentUserId: string;
  canCreate: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const panel = useDetailPanel();
  // Mount the panel from the first open on, so later closes still animate.
  const [panelUsed, setPanelUsed] = React.useState(false);
  if (panel.panelId && !panelUsed) setPanelUsed(true);
  React.useEffect(() => idlePrefetch(loadPanel, loadBoard), []);
  const view = (VIEWS.some((v) => v.id === search.get('view')) ? search.get('view') : 'table') as View;
  const chips = React.useMemo(() => new Set((search.get('chips') ?? '').split(',').filter(Boolean) as Chip[]), [search]);

  const [rows, setRows] = React.useState(initialRows);
  // Server refresh replaces local optimistic rows (derive-from-props pattern, no effect).
  const [seen, setSeen] = React.useState(initialRows);
  if (seen !== initialRows) {
    setSeen(initialRows);
    setRows(initialRows);
  }
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [hovered, setHovered] = React.useState<string | null>(null);

  const setParam = React.useCallback(
    (key: string, value: string | null) => {
      const p = new URLSearchParams(search.toString());
      if (value) p.set(key, value);
      else p.delete(key);
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, search],
  );

  const toggleChip = (c: Chip) => {
    const next = new Set(chips);
    if (next.has(c)) next.delete(c);
    else {
      next.add(c);
      if (c === 'rent') next.delete('sale');
      if (c === 'sale') next.delete('rent');
      if (c === 'live') next.delete('drafts');
      if (c === 'drafts') next.delete('live');
    }
    setParam('chips', [...next].join(',') || null);
  };

  const visible = React.useMemo(
    () => rows.filter((r) => !hidden.has(r.id) && CHIPS.every((c) => !chips.has(c.id) || c.test(r, currentUserId))),
    [rows, hidden, chips, currentUserId],
  );
  const current = rows.find((r) => r.id === panel.panelId && !hidden.has(r.id)) ?? null;

  const apply = React.useCallback((id: string, status: ListingStatus, published?: boolean) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status, ...(published !== undefined ? { isPublished: published } : {}) } : r)));
  }, []);

  // E edits the open listing; N starts a new one.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (e.key === 'e' && current?.canEdit) {
        e.preventDefault();
        router.push(`/app/listings/${current.id}`);
      } else if (e.key === 'n' && canCreate) {
        e.preventDefault();
        router.push('/app/listings/new');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, canCreate, router]);

  const remove = async (r: ListingRow) => {
    setHidden((s) => new Set(s).add(r.id));
    panel.close();
    const res = await deleteListing({ id: r.id });
    if (!res.ok) {
      setHidden((s) => { const n = new Set(s); n.delete(r.id); return n; });
      return void toast.error(res.error);
    }
    toast(`Deleted ${r.code}`, {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          const undo = await restoreListing({ id: r.id });
          if (!undo.ok) return void toast.error(undo.error);
          setHidden((s) => { const n = new Set(s); n.delete(r.id); return n; });
          router.refresh();
        },
      },
    });
  };

  const columns = React.useMemo<DataColumn<ListingRow>[]>(
    () => [
      {
        id: 'listing', header: 'Listing', width: 'minmax(280px,2.4fr)', value: (r) => r.title,
        cell: (r) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <Thumb url={r.coverUrl} blur={r.coverBlur} alt="" className="h-10 w-14 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{configLabel(r.propertyType, r.bhk)}{r.buildingName ? `, ${r.buildingName}` : ''}</span>
              <span className="block truncate text-ui-sm text-fg-muted"><span className="font-mono">{r.code}</span> · {r.microMarketName}</span>
            </span>
          </span>
        ),
      },
      { id: 'type', header: 'Type', width: '90px', value: (r) => LISTING_TYPE_LABEL[r.listingType], cell: (r) => <TypeBadge type={r.listingType} /> },
      {
        id: 'price', header: 'Price', width: '150px', align: 'right', value: (r) => (isRental(r.listingType) ? r.rentPaiseMonthly : r.pricePaise),
        cell: (r) => (
          <span className="flex flex-col items-end">
            <PriceTag type={r.listingType} pricePaise={r.pricePaise} rentPaise={r.rentPaiseMonthly} size="sm" />
            {isRental(r.listingType) ? null : <PerSqft paise={r.pricePerSqftPaise} />}
          </span>
        ),
      },
      { id: 'carpet', header: 'Carpet', width: '100px', align: 'right', hideBelow: 'md', value: (r) => r.carpetSqft, cell: (r) => (r.carpetSqft ? <span className="tabular-nums">{r.carpetSqft.toLocaleString('en-IN')} sq ft</span> : null) },
      { id: 'status', header: 'Status', width: '120px', value: (r) => STATUS_LABEL[r.status], cell: (r) => <StatusBadge status={r.status} /> },
      { id: 'web', header: 'Website', width: '100px', hideBelow: 'lg', value: (r) => r.isPublished, cell: (r) => (r.isPublished ? <Badge variant="success">Live</Badge> : <span className="text-fg-subtle">Hidden</span>) },
      { id: 'photos', header: 'Photos', width: '80px', align: 'right', hideBelow: 'lg', value: (r) => r.photoCount, cell: (r) => <span className={cn('tabular-nums', !r.photoReady && 'text-warning-700')}>{r.photoCount}</span> },
      { id: 'agent', header: 'Agent', width: '130px', hideBelow: 'md', value: (r) => r.agentName },
      { id: 'updated', header: 'Updated', width: '110px', hideBelow: 'lg', value: (r) => r.updatedAt, cell: (r) => <span className="text-fg-muted">{formatRelative(r.updatedAt)}</span> },
    ],
    [],
  );

  const filters = React.useMemo<FilterDef<ListingRow>[]>(
    () => [
      { id: 'status', label: 'Status', kind: 'multi', options: LISTING_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })), test: (r, v) => (v as string[]).includes(r.status) },
      { id: 'type', label: 'Type', kind: 'multi', options: LISTING_TYPES.map((t) => ({ value: t, label: LISTING_TYPE_LABEL[t] })), test: (r, v) => (v as string[]).includes(r.listingType) },
      { id: 'ptype', label: 'Property', kind: 'multi', options: PROPERTY_TYPES.map((t) => ({ value: t, label: PROPERTY_TYPE_LABEL[t] })), test: (r, v) => (v as string[]).includes(r.propertyType) },
      { id: 'market', label: 'Micro-market', kind: 'multi', options: markets.map((m) => ({ value: m.id, label: m.name })), test: (r, v) => (v as string[]).includes(r.microMarketId) },
      { id: 'bhk', label: 'BHK', kind: 'multi', options: [1, 2, 3, 4].map((n) => ({ value: String(n), label: n === 4 ? '4+ BHK' : `${n} BHK` })), test: (r, v) => (v as string[]).some((x) => (x === '4' ? (r.bhk ?? 0) >= 4 : r.bhk === Number(x))) },
      { id: 'furnishing', label: 'Furnishing', kind: 'multi', options: FURNISHINGS.map((f) => ({ value: f, label: FURNISHING_LABEL[f] })), test: (r, v) => !!r.furnishing && (v as string[]).includes(r.furnishing) },
      { id: 'agent', label: 'Agent', kind: 'select', options: agents.map((a) => ({ value: a.id, label: a.fullName })), test: (r, v) => r.agentUserId === v },
      {
        id: 'budget', label: 'Price (lakh)', kind: 'range',
        formatRange: ([a, b]) => `${a ?? 0} to ${b ?? 'any'} L`,
        test: (r, v) => {
          const [a, b] = v as [number | null, number | null];
          const amount = (isRental(r.listingType) ? r.rentPaiseMonthly : r.pricePaise) ?? 0;
          const lakh = amount / 100 / 100_000;
          return (a === null || lakh >= a) && (b === null || lakh <= b);
        },
      },
      { id: 'published', label: 'On website', kind: 'boolean', test: (r, v) => r.isPublished === v },
      { id: 'exclusive', label: 'Exclusive', kind: 'boolean', test: (r, v) => r.exclusive === v },
    ],
    [markets, agents],
  );

  const switcher = (
    <div className="inline-flex rounded-sm border border-border p-0.5" role="group" aria-label="View">
      {VIEWS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          data-testid={`view-${id}`}
          onClick={() => setParam('view', id === 'table' ? null : id)}
          className="inline-flex h-8 items-center gap-1.5 rounded-xs px-2.5 text-ui-sm text-fg-muted aria-pressed:bg-brand-50 aria-pressed:text-brand-700 max-md:h-10 dark:aria-pressed:bg-surface-raised dark:aria-pressed:text-fg"
        >
          <Icon className="size-4" aria-hidden /> {label}
        </button>
      ))}
    </div>
  );

  const chipRow = (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick filters">
      {CHIPS.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={chips.has(c.id)}
          data-testid={`chip-${c.id}`}
          onClick={() => toggleChip(c.id)}
          className="press h-7 rounded-full border border-border px-3 text-ui-sm text-fg-muted transition-colors duration-(--duration-micro) aria-pressed:border-brand-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 max-md:h-9 dark:aria-pressed:bg-surface-raised dark:aria-pressed:text-fg"
        >
          {c.label}
        </button>
      ))}
    </div>
  );

  const counts = React.useMemo(() => {
    const live = rows.filter((r) => r.status === 'available' && !hidden.has(r.id));
    return { live: live.length, web: live.filter((r) => r.isPublished).length };
  }, [rows, hidden]);

  const empty = (
    <EmptyState
      title="No listings match"
      description="Clear a filter, or add the next flat you have the keys for."
      action={canCreate ? <Button asChild><Link href="/app/listings/new"><Plus aria-hidden /> New listing</Link></Button> : undefined}
    />
  );

  return (
    <>
      <PageHeader
        title="Listings"
        description={`${counts.live} available, ${counts.web} live on the website.`}
        actions={canCreate ? (
          <div className="flex gap-2">
            <ImportDialog entity="listings" onDone={() => router.refresh()} />
            <Button asChild data-testid="new-listing">
              <Link href="/app/listings/new" aria-keyshortcuts="N"><Plus aria-hidden /> New listing</Link>
            </Button>
          </div>
        ) : null}
      />
      <div className="flex flex-col gap-3 px-4 pb-10 md:px-6">
        {chipRow}
        {view === 'table' ? (
          <DataTable
            module="listings"
            ariaLabel="Listings"
            rows={visible}
            columns={columns}
            getRowId={(r) => r.id}
            searchText={(r) => `${r.code} ${r.title} ${r.buildingName ?? ''} ${r.microMarketName} ${r.agentName ?? ''}`}
            searchPlaceholder="Search code, building, locality"
            filters={filters}
            onOpen={(r) => panel.open(r.id)}
            activeId={panel.panelId}
            exportName="listings"
            toolbar={switcher}
            empty={empty}
            rowClassName={(r) => (r.status === 'draft' ? 'text-fg-muted' : undefined)}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-ui-sm text-fg-muted">{visible.length} listings</p>
              {switcher}
            </div>
            {view === 'board' ? (
              <ListingsBoard rows={visible} apply={apply} onOpen={(r) => panel.open(r.id)} activeId={panel.panelId} />
            ) : (
              <MapView rows={visible} hovered={hovered} setHovered={setHovered} selected={panel.panelId} onSelect={(id) => panel.open(id)} />
            )}
          </>
        )}
      </div>

      {panelUsed ? <ListingPanel
        row={current}
        onClose={panel.close}
        tab={panel.tab}
        onTabChange={panel.setTab}
        canDelete={canDelete}
        onDelete={remove}
        onStatus={(r, to) => void runStatusMove(r, to, apply)}
        onPublishedChange={(id, published) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, isPublished: published } : r)))}
      /> : null}
    </>
  );
}

function MapView({
  rows, hovered, setHovered, selected, onSelect,
}: { rows: ListingRow[]; hovered: string | null; setHovered: (id: string | null) => void; selected: string | null; onSelect: (id: string) => void }) {
  const pinned = rows.filter((r) => r.lat != null && r.lng != null);
  const points = pinned.map((r) => ({
    id: r.id,
    lat: r.lat!,
    lng: r.lng!,
    title: `${configLabel(r.propertyType, r.bhk)}${r.buildingName ? `, ${r.buildingName}` : ''}`,
    pricePaise: isRental(r.listingType) ? null : r.pricePaise,
    rentPaise: isRental(r.listingType) ? r.rentPaiseMonthly : null,
    subtitle: `${r.code} · ${r.microMarketName}`,
    imageUrl: r.coverUrl,
  }));
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      <ListingsMap
        points={points}
        selectedId={selected}
        hoveredId={hovered}
        onSelect={onSelect}
        onHover={setHovered}
        className="h-[calc(100dvh-15rem)] min-h-96 rounded-md border border-border"
        aria-label="Map of listings"
      />
      <ul className="max-h-[calc(100dvh-15rem)] divide-y divide-border overflow-y-auto rounded-md border border-border" aria-label="Listings on the map">
        {pinned.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              onMouseEnter={() => setHovered(r.id)}
              onMouseLeave={() => setHovered(null)}
              className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-surface-raised', (selected === r.id || hovered === r.id) && 'bg-brand-50 dark:bg-surface-raised')}
            >
              <Thumb url={r.coverUrl} blur={r.coverBlur} alt="" className="h-10 w-14 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ui-sm font-medium">{configLabel(r.propertyType, r.bhk)}{r.buildingName ? `, ${r.buildingName}` : ''}</span>
                <PriceTag type={r.listingType} pricePaise={r.pricePaise} rentPaise={r.rentPaiseMonthly} size="sm" />
              </span>
            </button>
          </li>
        ))}
        {rows.length > pinned.length ? (
          <li className="px-3 py-2 text-caption text-fg-muted">{rows.length - pinned.length} listings have no map pin yet. Add the building location to place them.</li>
        ) : null}
      </ul>
    </div>
  );
}
