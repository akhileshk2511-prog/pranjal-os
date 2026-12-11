'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Home } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { DataTable, DetailPanel, FactGrid, PanelSection, useDetailPanel, type DataColumn, type FilterDef } from '@/components/app/data';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatRent } from '@/lib/format';
import { ListingMiniList, PanelLoading, StatusBadge } from '@/modules/buildings/components/pms-ui';
import type { MarketOption } from '@/modules/micro-markets/queries';
import { FURNISHING_LABELS, MANDATE_KIND_LABELS, MANDATE_STATUS_LABELS, PROPERTY_TYPE_LABELS, RELATION_LABELS } from '@/modules/owners/schema';
import { fetchPropertyDetail } from '@/modules/properties/actions';
import type { PropertyRow } from '@/modules/properties/queries';

const label = <T extends Record<string, string>>(map: T, key: string | null) => (key ? (map as Record<string, string>)[key] ?? key.replace(/_/g, ' ') : null);

function unitTitle(p: PropertyRow): string {
  const kind = p.bhk ? `${p.bhk} BHK` : label(PROPERTY_TYPE_LABELS, p.propertyType);
  return `${kind}, ${p.buildingName ?? p.marketName}`;
}
function unitWhere(p: PropertyRow): string {
  return [p.wing ? `Wing ${p.wing}` : null, p.unitNumber ? `Unit ${p.unitNumber}` : null, p.floorNumber !== null ? `Floor ${p.floorNumber}${p.totalFloors ? ` of ${p.totalFloors}` : ''}` : null].filter(Boolean).join(', ');
}

export function PropertiesClient({ rows, markets, showOwners }: { rows: PropertyRow[]; markets: MarketOption[]; showOwners: boolean }) {
  const panel = useDetailPanel();
  const current = rows.find((r) => r.id === panel.panelId) ?? null;

  const columns = React.useMemo<DataColumn<PropertyRow>[]>(() => {
    const cols: DataColumn<PropertyRow>[] = [
      {
        id: 'unit', header: 'Property', width: 'minmax(240px,2fr)', value: unitTitle,
        cell: (r) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg"><Home className="size-4" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{unitTitle(r)}</span>
              <span className="block truncate text-ui-sm text-fg-muted">{unitWhere(r) || r.marketName}</span>
            </span>
          </span>
        ),
      },
      { id: 'market', header: 'Micro-market', hideBelow: 'md', value: (r) => r.marketName },
      { id: 'segment', header: 'Segment', width: '120px', hideBelow: 'lg', value: (r) => (r.segment === 'commercial' ? 'Commercial' : 'Residential') },
      { id: 'carpet', header: 'Carpet sq ft', width: '110px', align: 'right', hideBelow: 'sm', value: (r) => r.carpetSqft },
      { id: 'furnishing', header: 'Furnishing', width: '140px', hideBelow: 'lg', value: (r) => label(FURNISHING_LABELS, r.furnishing) },
      { id: 'listing', header: 'Latest listing', width: '150px', value: (r) => r.latestListingStatus, cell: (r) => (r.latestListingStatus ? <StatusBadge status={r.latestListingStatus} /> : <span className="text-fg-subtle">Not listed</span>) },
    ];
    if (showOwners) cols.splice(3, 0, { id: 'owner', header: 'Owner', width: '160px', hideBelow: 'md', value: (r) => r.primaryOwner });
    return cols;
  }, [showOwners]);

  const filters = React.useMemo<FilterDef<PropertyRow>[]>(
    () => [
      { id: 'market', label: 'Micro-market', kind: 'multi', options: markets.map((m) => ({ value: m.id, label: m.name })), test: (r, v) => (v as string[]).includes(r.microMarketId) },
      { id: 'segment', label: 'Segment', kind: 'select', options: [{ value: 'residential', label: 'Residential' }, { value: 'commercial', label: 'Commercial' }], test: (r, v) => r.segment === v },
      { id: 'bhk', label: 'BHK', kind: 'multi', options: ['1', '2', '3', '4', '5'].map((b) => ({ value: b, label: b === '5' ? '5+ BHK' : `${b} BHK` })), test: (r, v) => (v as string[]).some((b) => (b === '5' ? (r.bhk ?? 0) >= 5 : Math.floor(r.bhk ?? 0) === Number(b))) },
      { id: 'listed', label: 'Has a listing', kind: 'boolean', test: (r, v) => (r.listingsCount > 0) === v },
      { id: 'carpet', label: 'Carpet sq ft', kind: 'range', formatRange: ([a, b]) => `${a ?? 0} to ${b ?? 'any'} sq ft`, test: (r, v) => {
        const [a, b] = v as [number | null, number | null];
        if (r.carpetSqft === null) return false;
        return (a === null || r.carpetSqft >= a) && (b === null || r.carpetSqft <= b);
      } },
    ],
    [markets],
  );

  return (
    <>
      <PageHeader
        title="Properties"
        description={`${rows.length} physical units on file. A unit can be listed many times over the years; its owners and history stay here.`}
      />
      <div className="px-4 pb-10 md:px-6">
        <DataTable
          module="properties"
          ariaLabel="Properties"
          rows={rows}
          columns={columns}
          getRowId={(r) => r.id}
          searchText={(r) => `${unitTitle(r)} ${unitWhere(r)} ${r.marketName} ${r.primaryOwner ?? ''} ${r.latestListingCode ?? ''}`}
          searchPlaceholder="Search building, wing, owner or listing code"
          filters={filters}
          onOpen={(r) => panel.open(r.id)}
          activeId={panel.panelId}
          exportName="properties"
          empty={<EmptyState title="No properties yet" description="Properties are added from an owner, or when you create a listing." />}
        />
      </div>

      <DetailPanel
        open={!!current}
        onClose={panel.close}
        title={current ? unitTitle(current) : ''}
        subtitle={current ? [unitWhere(current), current.marketName].filter(Boolean).join(', ') : undefined}
        badges={current ? <Badge variant={current.segment === 'commercial' ? 'info' : 'neutral'}>{current.segment === 'commercial' ? 'Commercial' : 'Residential'}</Badge> : null}
        tab={panel.tab}
        onTabChange={panel.setTab}
        tabs={current ? [
          { id: 'overview', label: 'Overview', content: <PropertyOverview p={current} /> },
          { id: 'listings', label: 'Listings', count: current.listingsCount, content: () => <PropertyListings id={current.id} /> },
          ...(showOwners ? [{ id: 'owners', label: 'Owners and mandates', content: () => <PropertyOwners id={current.id} /> }] : []),
        ] : []}
      />
    </>
  );
}

function PropertyOverview({ p }: { p: PropertyRow }) {
  return (
    <PanelSection title="Unit facts">
      <FactGrid
        items={[
          { label: 'Building', value: p.buildingName },
          { label: 'Micro-market', value: p.marketName },
          { label: 'Type', value: label(PROPERTY_TYPE_LABELS, p.propertyType) },
          { label: 'Wing', value: p.wing },
          { label: 'Unit number', value: p.unitNumber },
          { label: 'Floor', value: p.floorNumber !== null ? `${p.floorNumber}${p.totalFloors ? ` of ${p.totalFloors}` : ''}` : null },
          { label: 'BHK', value: p.bhk },
          { label: 'Bathrooms', value: p.bathrooms },
          { label: 'Carpet area', value: p.carpetSqft ? `${p.carpetSqft} sq ft` : null },
          { label: 'Built-up area', value: p.builtUpSqft ? `${p.builtUpSqft} sq ft` : null },
          { label: 'Facing', value: p.facing },
          { label: 'Furnishing', value: label(FURNISHING_LABELS, p.furnishing) },
          { label: 'Parking', value: p.coveredParking + p.openParking ? `${p.coveredParking} covered, ${p.openParking} open` : 'None' },
          { label: 'Age', value: p.ageYears !== null ? `${p.ageYears} yrs` : null },
          { label: 'Maintenance', value: p.maintenancePaiseMonthly ? formatRent(p.maintenancePaiseMonthly) : null },
          { label: 'Keys', value: p.keysLocation },
          { label: 'Primary owner', value: p.primaryOwner },
        ]}
      />
    </PanelSection>
  );
}

function usePropertyDetail(id: string) {
  return useQuery({ queryKey: ['property-detail', id], queryFn: () => fetchPropertyDetail(id), staleTime: 30_000 });
}

function PropertyListings({ id }: { id: string }) {
  const q = usePropertyDetail(id);
  if (q.isPending) return <PanelLoading />;
  return <ListingMiniList items={q.data?.listings ?? []} empty="This unit has never been listed." />;
}

function PropertyOwners({ id }: { id: string }) {
  const q = usePropertyDetail(id);
  if (q.isPending) return <PanelLoading />;
  const owners = q.data?.owners ?? [];
  const mandates = q.data?.mandates ?? [];
  return (
    <>
      <PanelSection title="Owners">
        {owners.length === 0 ? <p className="text-ui text-fg-muted">No owner linked yet. Link one from the owner&apos;s page.</p> : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {owners.map((o) => (
              <li key={o.contactId}>
                <a href={`/app/owners?panel=${o.contactId}`} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-surface-raised">
                  <span className="truncate text-ui font-medium">{o.fullName}</span>
                  <Badge variant={o.isPrimary ? 'brand' : 'neutral'}>{label(RELATION_LABELS, o.relation)}</Badge>
                </a>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
      <PanelSection title="Mandates">
        {mandates.length === 0 ? <p className="text-ui text-fg-muted">No mandates on file.</p> : (
          <ul className="flex flex-col gap-2">
            {mandates.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5 text-ui">
                <span>
                  <span className="block font-medium">{label(MANDATE_KIND_LABELS, m.kind)} with {m.ownerName}</span>
                  <span className="block text-ui-sm text-fg-muted">{m.startDate ? formatDate(m.startDate) : 'No start'} to {m.endDate ? formatDate(m.endDate) : 'no end'}</span>
                </span>
                <Badge variant={m.status === 'active' ? 'success' : 'neutral'}>{label(MANDATE_STATUS_LABELS, m.status)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </PanelSection>
    </>
  );
}
