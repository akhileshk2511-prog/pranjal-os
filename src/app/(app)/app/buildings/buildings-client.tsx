'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Building2, Map as MapIcon, Pencil, Plus, Rows3, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { ListingsMap } from '@/components/app/map';
import { DataTable, DetailPanel, FactGrid, PanelSection, useDetailPanel, type DataColumn, type FilterDef } from '@/components/app/data';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { createBuilding, deleteBuilding, fetchBuildingDetail, restoreBuilding, updateBuilding } from '@/modules/buildings/actions';
import { Chips, ListingMiniList, num, PanelLoading, Placeholder } from '@/modules/buildings/components/pms-ui';
import type { BuildingRow } from '@/modules/buildings/queries';
import { CERT_LABELS, CERT_STATUS } from '@/modules/buildings/schema';
import type { PmsOptions } from '@/modules/micro-markets/queries';

type Draft = {
  id?: string;
  name: string;
  microMarketId: string;
  developerId: string;
  address: string;
  landmark: string;
  pincode: string;
  lat: string;
  lng: string;
  yearBuilt: string;
  totalFloors: string;
  wings: string;
  unitsCount: string;
  ocStatus: (typeof CERT_STATUS)[number];
  ccStatus: (typeof CERT_STATUS)[number];
  societyRegistered: boolean;
  amenityKeys: string[];
  description: string;
  isPublished: boolean;
};

const blank = (marketId: string): Draft => ({
  name: '', microMarketId: marketId, developerId: '', address: '', landmark: '', pincode: '', lat: '', lng: '', yearBuilt: '', totalFloors: '',
  wings: '', unitsCount: '', ocStatus: 'unknown', ccStatus: 'unknown', societyRegistered: true, amenityKeys: [], description: '', isPublished: false,
});

const fromRow = (b: BuildingRow): Draft => ({
  id: b.id, name: b.name, microMarketId: b.microMarketId, developerId: b.developerId ?? '', address: b.address ?? '', landmark: b.landmark ?? '',
  pincode: b.pincode ?? '', lat: b.lat?.toString() ?? '', lng: b.lng?.toString() ?? '', yearBuilt: b.yearBuilt?.toString() ?? '',
  totalFloors: b.totalFloors?.toString() ?? '', wings: b.wings.join(', '), unitsCount: b.unitsCount?.toString() ?? '', ocStatus: b.ocStatus,
  ccStatus: b.ccStatus, societyRegistered: b.societyRegistered ?? false, amenityKeys: b.amenityKeys, description: b.description ?? '', isPublished: b.isPublished,
});

export function BuildingsClient({
  rows, options, canCreate, canEdit, canDelete,
}: { rows: BuildingRow[]; options: PmsOptions; canCreate: boolean; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const panel = useDetailPanel();
  const [view, setView] = React.useState<'table' | 'map'>('table');
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const visibleRows = React.useMemo(() => rows.filter((r) => !hidden.has(r.id)), [rows, hidden]);
  const amenityName = React.useMemo(() => new Map(options.amenities.map((a) => [a.key, a.name])), [options.amenities]);
  const current = visibleRows.find((r) => r.id === panel.panelId) ?? null;
  const year = new Date().getFullYear();

  const columns = React.useMemo<DataColumn<BuildingRow>[]>(
    () => [
      {
        id: 'name', header: 'Building or society', width: 'minmax(240px,2fr)', value: (r) => r.name,
        cell: (r) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg"><Building2 className="size-4" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.name}</span>
              <span className="block truncate text-ui-sm text-fg-muted">{r.landmark ?? r.address ?? r.marketName}</span>
            </span>
          </span>
        ),
      },
      { id: 'market', header: 'Micro-market', value: (r) => r.marketName },
      { id: 'age', header: 'Built', width: '110px', hideBelow: 'md', value: (r) => r.yearBuilt, cell: (r) => (r.yearBuilt ? <span className="tabular-nums">{r.yearBuilt} <span className="text-fg-muted">({year - r.yearBuilt} yrs)</span></span> : <span className="text-fg-subtle">Not known</span>) },
      { id: 'floors', header: 'Floors', width: '80px', align: 'right', hideBelow: 'lg', value: (r) => r.totalFloors },
      { id: 'oc', header: 'OC', width: '110px', hideBelow: 'md', value: (r) => CERT_LABELS[r.ocStatus], cell: (r) => <Badge variant={r.ocStatus === 'received' ? 'success' : r.ocStatus === 'unknown' ? 'neutral' : 'warning'}>{CERT_LABELS[r.ocStatus]}</Badge> },
      { id: 'rent', header: 'For rent', width: '90px', align: 'right', value: (r) => r.availableRent },
      { id: 'sale', header: 'For sale', width: '90px', align: 'right', value: (r) => r.availableSale },
      { id: 'published', header: 'On website', width: '110px', hideBelow: 'lg', value: (r) => r.isPublished, cell: (r) => (r.isPublished ? <Badge variant="success">Published</Badge> : <Badge variant="neutral">Hidden</Badge>) },
    ],
    [year],
  );

  const filters = React.useMemo<FilterDef<BuildingRow>[]>(
    () => [
      { id: 'market', label: 'Micro-market', kind: 'multi', options: options.markets.map((m) => ({ value: m.id, label: m.name })), test: (r, v) => (v as string[]).includes(r.microMarketId) },
      { id: 'oc', label: 'OC status', kind: 'select', options: CERT_STATUS.map((s) => ({ value: s, label: CERT_LABELS[s] })), test: (r, v) => r.ocStatus === v },
      { id: 'live', label: 'Has available listings', kind: 'boolean', test: (r, v) => (r.availableRent + r.availableSale > 0) === v },
      { id: 'published', label: 'On website', kind: 'boolean', test: (r, v) => r.isPublished === v },
      { id: 'age', label: 'Age (years)', kind: 'range', formatRange: ([a, b]) => `${a ?? 0} to ${b ?? 'any'} yrs`, test: (r, v) => {
        const [a, b] = v as [number | null, number | null];
        if (!r.yearBuilt) return false;
        const age = year - r.yearBuilt;
        return (a === null || age >= a) && (b === null || age <= b);
      } },
    ],
    [options.markets, year],
  );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const payload = {
      name: draft.name, microMarketId: draft.microMarketId, developerId: draft.developerId || null, address: draft.address, landmark: draft.landmark,
      pincode: draft.pincode, lat: num(draft.lat), lng: num(draft.lng), yearBuilt: num(draft.yearBuilt), totalFloors: num(draft.totalFloors),
      wings: draft.wings.split(',').map((w) => w.trim()).filter(Boolean), unitsCount: num(draft.unitsCount), ocStatus: draft.ocStatus, ccStatus: draft.ccStatus,
      societyRegistered: draft.societyRegistered, amenityKeys: draft.amenityKeys, description: draft.description, isPublished: draft.isPublished,
    };
    startTransition(async () => {
      const res = draft.id ? await updateBuilding({ ...payload, id: draft.id }) : await createBuilding(payload);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(draft.id ? `Saved ${draft.name}` : `Added ${draft.name}`);
      setDraft(null);
      router.refresh();
      if (!draft.id) panel.open(res.data.id);
    });
  };

  const remove = (b: BuildingRow) => {
    setHidden((s) => new Set(s).add(b.id));
    panel.close();
    startTransition(async () => {
      const res = await deleteBuilding({ id: b.id });
      if (!res.ok) {
        setHidden((s) => { const n = new Set(s); n.delete(b.id); return n; });
        toast.error(res.error);
        return;
      }
      toast(`Deleted ${b.name}`, {
        duration: 6000,
        action: { label: 'Undo', onClick: async () => {
          const undo = await restoreBuilding({ id: b.id });
          if (undo.ok) {
            setHidden((s) => { const n = new Set(s); n.delete(b.id); return n; });
            router.refresh();
          } else toast.error(undo.error);
        } },
      });
      router.refresh();
    });
  };

  return (
    <>
      <PageHeader
        title="Buildings and societies"
        description={`${visibleRows.length} buildings across ${new Set(visibleRows.map((r) => r.microMarketId)).size} micro-markets. Every listing and society page builds on these.`}
        actions={canCreate ? <Button onClick={() => { setErrors({}); setDraft(blank(options.markets[1]?.id ?? options.markets[0]?.id ?? '')); }}><Plus aria-hidden /> Add building</Button> : null}
      />
      <div className="px-4 pb-10 md:px-6">
        {view === 'table' ? (
          <DataTable
            module="buildings"
            ariaLabel="Buildings"
            rows={visibleRows}
            columns={columns}
            getRowId={(r) => r.id}
            searchText={(r) => `${r.name} ${r.marketName} ${r.address ?? ''} ${r.landmark ?? ''} ${r.pincode ?? ''}`}
            searchPlaceholder="Search buildings, roads, pincodes"
            filters={filters}
            onOpen={(r) => panel.open(r.id)}
            activeId={panel.panelId}
            exportName="buildings"
            toolbar={<ViewToggle view={view} onChange={setView} />}
            empty={<EmptyState title="No buildings yet" description="Add the societies and commercial buildings you work in. Listings, owners and society pages hang off them." />}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex justify-end"><ViewToggle view={view} onChange={setView} /></div>
            <ListingsMap
              aria-label="Buildings map"
              className="h-[min(70vh,640px)] rounded-md border border-border"
              points={visibleRows
                .filter((r) => r.lat != null && r.lng != null)
                .map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, title: r.name, subtitle: r.marketName, label: r.name.length > 18 ? `${r.name.slice(0, 17)}...` : r.name }))}
              selectedId={panel.panelId}
              onSelect={(id) => panel.open(id)}
            />
          </div>
        )}
      </div>

      <DetailPanel
        open={!!current}
        onClose={panel.close}
        title={current?.name ?? ''}
        subtitle={current ? `${current.marketName}${current.address ? `, ${current.address}` : ''}` : undefined}
        badges={current ? <>{current.isPublished ? <Badge variant="success">On website</Badge> : <Badge variant="neutral">Hidden from website</Badge>}<Badge variant={current.ocStatus === 'received' ? 'success' : 'warning'}>OC {CERT_LABELS[current.ocStatus].toLowerCase()}</Badge></> : null}
        actions={current ? (
          <>
            {canEdit ? <Button size="sm" variant="secondary" onClick={() => { setErrors({}); setDraft(fromRow(current)); }}><Pencil aria-hidden /> Edit</Button> : null}
            {canDelete ? <Button size="sm" variant="ghost" onClick={() => remove(current)}><Trash2 aria-hidden /> Delete</Button> : null}
          </>
        ) : null}
        tab={panel.tab}
        onTabChange={panel.setTab}
        tabs={current ? [
          { id: 'overview', label: 'Overview', content: <BuildingOverview b={current} amenityName={amenityName} year={year} /> },
          { id: 'listings', label: 'Listings', count: current.listingsCount, content: () => <BuildingListings id={current.id} /> },
          { id: 'owners', label: 'Owners', content: () => <BuildingOwners id={current.id} /> },
          { id: 'documents', label: 'Documents', content: () => <BuildingDocuments id={current.id} /> },
        ] : []}
      />

      <Sheet open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{draft?.id ? `Edit ${draft.name}` : 'Add building'}</SheetTitle>
            <SheetDescription>Use the society name buyers search for. The unit number of a flat is never shown publicly.</SheetDescription>
          </SheetHeader>
          {draft ? (
            <form onSubmit={save} className="flex flex-col gap-4 px-4 pb-6" noValidate>
              <Field id="b-name" label="Name" error={errors.name}>
                <Input id="b-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-invalid={!!errors.name} autoFocus />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="b-market" label="Micro-market" error={errors.microMarketId}>
                  <NativeSelect id="b-market" value={draft.microMarketId} onChange={(e) => setDraft({ ...draft, microMarketId: e.target.value })}>
                    {options.markets.map((m) => <option key={m.id} value={m.id}>{m.parentId ? `  ${m.name}` : m.name}</option>)}
                  </NativeSelect>
                </Field>
                <Field id="b-dev" label="Developer (optional)">
                  <NativeSelect id="b-dev" value={draft.developerId} onChange={(e) => setDraft({ ...draft, developerId: e.target.value })}>
                    <option value="">None or not known</option>
                    {options.developers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </NativeSelect>
                </Field>
              </div>
              <Field id="b-address" label="Address" error={errors.address}>
                <Input id="b-address" value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="b-landmark" label="Landmark" hint="For example, near Lokhandwala market">
                  <Input id="b-landmark" value={draft.landmark} onChange={(e) => setDraft({ ...draft, landmark: e.target.value })} />
                </Field>
                <Field id="b-pin" label="Pincode" error={errors.pincode}>
                  <Input id="b-pin" inputMode="numeric" maxLength={6} value={draft.pincode} onChange={(e) => setDraft({ ...draft, pincode: e.target.value })} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="b-lat" label="Latitude" hint="Drop a pin on the map later" error={errors.lat}>
                  <Input id="b-lat" inputMode="decimal" value={draft.lat} onChange={(e) => setDraft({ ...draft, lat: e.target.value })} />
                </Field>
                <Field id="b-lng" label="Longitude" error={errors.lng}>
                  <Input id="b-lng" inputMode="decimal" value={draft.lng} onChange={(e) => setDraft({ ...draft, lng: e.target.value })} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="b-year" label="Year built" error={errors.yearBuilt}>
                  <Input id="b-year" inputMode="numeric" value={draft.yearBuilt} onChange={(e) => setDraft({ ...draft, yearBuilt: e.target.value })} />
                </Field>
                <Field id="b-floors" label="Total floors" error={errors.totalFloors}>
                  <Input id="b-floors" inputMode="numeric" value={draft.totalFloors} onChange={(e) => setDraft({ ...draft, totalFloors: e.target.value })} />
                </Field>
                <Field id="b-units" label="Units" error={errors.unitsCount}>
                  <Input id="b-units" inputMode="numeric" value={draft.unitsCount} onChange={(e) => setDraft({ ...draft, unitsCount: e.target.value })} />
                </Field>
              </div>
              <Field id="b-wings" label="Wings" hint="Comma separated, for example A, B, C">
                <Input id="b-wings" value={draft.wings} onChange={(e) => setDraft({ ...draft, wings: e.target.value })} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="b-oc" label="OC (occupancy certificate)">
                  <NativeSelect id="b-oc" value={draft.ocStatus} onChange={(e) => setDraft({ ...draft, ocStatus: e.target.value as Draft['ocStatus'] })}>
                    {CERT_STATUS.map((s) => <option key={s} value={s}>{CERT_LABELS[s]}</option>)}
                  </NativeSelect>
                </Field>
                <Field id="b-cc" label="CC (commencement certificate)">
                  <NativeSelect id="b-cc" value={draft.ccStatus} onChange={(e) => setDraft({ ...draft, ccStatus: e.target.value as Draft['ccStatus'] })}>
                    {CERT_STATUS.map((s) => <option key={s} value={s}>{CERT_LABELS[s]}</option>)}
                  </NativeSelect>
                </Field>
              </div>
              <Field id="b-amen" label="Amenities">
                <CheckList id="b-amen" options={options.amenities.filter((a) => a.category !== 'unit').map((a) => ({ id: a.key, name: a.name }))} value={draft.amenityKeys} onChange={(v) => setDraft({ ...draft, amenityKeys: v })} />
              </Field>
              <Field id="b-desc" label="About the building" hint="Shown on the public society page. Facts only.">
                <Textarea id="b-desc" rows={4} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </Field>
              <label className="flex items-center gap-2 text-ui">
                <input type="checkbox" className="size-4" checked={draft.societyRegistered} onChange={(e) => setDraft({ ...draft, societyRegistered: e.target.checked })} />
                Registered housing society
              </label>
              <label className="flex items-center gap-2 text-ui">
                <input type="checkbox" className="size-4" checked={draft.isPublished} onChange={(e) => setDraft({ ...draft, isPublished: e.target.checked })} />
                Show a society page on the website
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Saving' : draft.id ? 'Save changes' : 'Add building'}</Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function ViewToggle({ view, onChange }: { view: 'table' | 'map'; onChange: (v: 'table' | 'map') => void }) {
  return (
    <div className="inline-flex rounded-sm border border-border p-0.5" role="group" aria-label="View">
      {(['table', 'map'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          className="inline-flex h-8 items-center gap-1.5 rounded-xs px-2.5 text-ui-sm text-fg-muted aria-pressed:bg-brand-50 aria-pressed:text-brand-700 max-md:h-10 dark:aria-pressed:bg-surface-raised dark:aria-pressed:text-fg"
        >
          {v === 'table' ? <Rows3 className="size-4" aria-hidden /> : <MapIcon className="size-4" aria-hidden />}
          {v === 'table' ? 'Table' : 'Map'}
        </button>
      ))}
    </div>
  );
}

function BuildingOverview({ b, amenityName, year }: { b: BuildingRow; amenityName: Map<string, string>; year: number }) {
  return (
    <>
      <PanelSection title="Facts">
        <FactGrid
          items={[
            { label: 'Micro-market', value: b.marketName },
            { label: 'Developer', value: b.developerName },
            { label: 'Year built', value: b.yearBuilt ? `${b.yearBuilt} (${year - b.yearBuilt} yrs)` : null },
            { label: 'Floors', value: b.totalFloors },
            { label: 'Wings', value: b.wings.length ? b.wings.join(', ') : null },
            { label: 'Units', value: b.unitsCount },
            { label: 'OC', value: CERT_LABELS[b.ocStatus] },
            { label: 'CC', value: CERT_LABELS[b.ccStatus] },
            { label: 'Society registered', value: b.societyRegistered === null ? null : b.societyRegistered ? 'Yes' : 'No' },
            { label: 'Pincode', value: b.pincode },
            { label: 'Properties on file', value: b.propertiesCount },
            { label: 'Available now', value: `${b.availableRent} rent, ${b.availableSale} sale` },
          ]}
        />
      </PanelSection>
      <PanelSection title="Amenities">
        <Chips items={b.amenityKeys.map((k) => amenityName.get(k) ?? k)} />
      </PanelSection>
      {b.description ? (
        <PanelSection title="About">
          <p className="text-ui whitespace-pre-line text-fg-muted">{b.description}</p>
        </PanelSection>
      ) : null}
    </>
  );
}

function useBuildingDetail(id: string) {
  return useQuery({ queryKey: ['building-detail', id], queryFn: () => fetchBuildingDetail(id), staleTime: 30_000 });
}

function BuildingListings({ id }: { id: string }) {
  const q = useBuildingDetail(id);
  if (q.isPending) return <PanelLoading />;
  return <ListingMiniList items={q.data?.listings ?? []} empty="No listings in this building yet." />;
}

const DOC_LABEL: Record<string, string> = {
  oc: 'Occupation certificate', cc: 'Commencement certificate', society_noc: 'Society NOC', index_ii: 'Index II',
  title_deed: 'Title deed', property_tax_receipt: 'Property tax receipt', rera_certificate: 'MahaRERA certificate',
};

function BuildingDocuments({ id }: { id: string }) {
  const q = useBuildingDetail(id);
  if (q.isPending) return <PanelLoading />;
  const docs = q.data?.documents ?? [];
  if (!docs.length) {
    return (
      <Placeholder title="No society papers yet">
        OC, CC, society NOC and similar papers attached to any listing or unit in this building show here. Add them from a listing&apos;s Documents tab.
      </Placeholder>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-md border border-border" data-testid="building-documents">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
          <span className="min-w-0">
            <span className="block truncate text-ui font-medium">{DOC_LABEL[d.kind] ?? d.kind}</span>
            <span className="block text-caption text-fg-muted">
              {[d.name, d.listingCode ? `on ${d.listingCode}` : null, d.expiresAt ? `expires ${formatDate(d.expiresAt)}` : null].filter(Boolean).join(', ')}
            </span>
          </span>
          {d.verified ? <Badge variant="success">Verified</Badge> : <Badge variant="warning">Not verified</Badge>}
        </li>
      ))}
    </ul>
  );
}

function BuildingOwners({ id }: { id: string }) {
  const q = useBuildingDetail(id);
  if (q.isPending) return <PanelLoading />;
  if (q.data?.owners === null) return <p className="text-ui text-fg-muted">Your role does not include owner details.</p>;
  const owners = q.data?.owners ?? [];
  if (!owners.length) return <p className="text-ui text-fg-muted">No owners linked to units in this building yet.</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {owners.map((o) => (
        <li key={`${o.contactId}-${o.unitLabel}`}>
          <a href={`/app/owners?panel=${o.contactId}`} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-surface-raised">
            <span className="min-w-0">
              <span className="block truncate text-ui font-medium">{o.fullName}</span>
              <span className="block text-caption text-fg-muted">{o.unitLabel}</span>
            </span>
            <Badge variant="neutral">{o.relation.replace('_', '-')}</Badge>
          </a>
        </li>
      ))}
    </ul>
  );
}
