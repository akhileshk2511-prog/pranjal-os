'use client';
// Listing detail panel (right sheet): Overview, Media, Owner, Matches, Activity, Documents, Publishing.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DetailPanel, FactGrid, PanelSection } from '@/components/app/data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatFloor, formatINR, formatPhone } from '@/lib/format';
import { MatchesPanel } from '@/modules/matching/components';
import { ListingBookVisit } from '@/modules/visits/components/listing-book-visit';
import { Chips, PanelLoading, Placeholder } from '@/modules/buildings/components/pms-ui';
import { duplicateListing, saveWebsiteFields, setListingPublished } from '../actions';
import {
  AMENITY_LABEL, CERT_LABEL, FACING_LABEL, FURNISHING_LABEL, isRental, LISTING_STATUSES, PET_LABEL, ROOM_TAG_LABEL,
  STATUS_LABEL, TENANT_LABEL, type ListingStatus,
} from '../constants';
import { READINESS_ITEMS } from '../service';
import { fetchListingDetail } from '../read-actions';
import type { ListingDetail, ListingRow } from '../types';
// M15 lane B: price check from comparables, loaded only when the overview opens.
const PriceSuggestionLazy = React.lazy(() => import('@/modules/ai/pricing/components/price-suggestion').then((m) => ({ default: m.PriceSuggestionBox })));
import { AreaTag, configLabel, PerSqft, PriceTag, StatusBadge, Thumb, TypeBadge } from './listing-ui';

export const listingDetailKey = (id: string) => ['listing-detail', id] as const;

export function ListingPanel({
  row, onClose, tab, onTabChange, canDelete, onDelete, onStatus, onPublishedChange,
}: {
  row: ListingRow | null;
  onClose: () => void;
  tab: string | null;
  onTabChange: (t: string) => void;
  canDelete: boolean;
  onDelete: (row: ListingRow) => void;
  onStatus: (row: ListingRow, to: ListingStatus) => void;
  onPublishedChange: (id: string, published: boolean) => void;
}) {
  return (
    <DetailPanel
      open={!!row}
      onClose={onClose}
      title={row?.title ?? ''}
      subtitle={row ? `${row.code} · ${row.microMarketName}` : undefined}
      badges={row ? (
        <>
          <StatusBadge status={row.status} />
          <TypeBadge type={row.listingType} />
          {row.isPublished ? <Badge variant="success">On website</Badge> : null}
          {row.exclusive ? <Badge variant="accent">Exclusive</Badge> : null}
        </>
      ) : null}
      actions={row ? <PanelActions row={row} canDelete={canDelete} onDelete={onDelete} onStatus={onStatus} /> : null}
      tab={tab}
      onTabChange={onTabChange}
      tabs={row ? [
        { id: 'overview', label: 'Overview', content: () => <WithDetail id={row.id}>{(d) => <Overview d={d} />}</WithDetail> },
        { id: 'media', label: 'Media', count: row.photoCount, content: () => <WithDetail id={row.id}>{(d) => <MediaTab d={d} />}</WithDetail> },
        { id: 'owner', label: 'Owner', content: () => <WithDetail id={row.id}>{(d) => <OwnerTab d={d} />}</WithDetail> },
        { id: 'matches', label: 'Matches', content: () => <MatchesPanel listingId={row.id} /> },
        { id: 'activity', label: 'Activity', content: () => <WithDetail id={row.id}>{(d) => <ActivityTab d={d} />}</WithDetail> },
        { id: 'documents', label: 'Documents', content: () => <WithDetail id={row.id}>{(d) => <DocumentsTab d={d} />}</WithDetail> },
        { id: 'publishing', label: 'Publishing', content: () => <WithDetail id={row.id}>{(d) => <PublishingTab d={d} onPublishedChange={onPublishedChange} />}</WithDetail> },
      ] : []}
    />
  );
}

function PanelActions({
  row, canDelete, onDelete, onStatus,
}: { row: ListingRow; canDelete: boolean; onDelete: (r: ListingRow) => void; onStatus: (r: ListingRow, to: ListingStatus) => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const duplicate = async () => {
    setBusy(true);
    const res = await duplicateListing({ id: row.id });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Copied as draft ${res.data.code}`);
    router.push(`/app/listings/${res.data.id}`);
  };
  return (
    <>
      {row.canEdit ? (
        <Button size="sm" variant="secondary" asChild>
          <Link href={`/app/listings/${row.id}`} aria-keyshortcuts="E"><Pencil aria-hidden /> Edit</Link>
        </Button>
      ) : null}
      {row.canEdit ? (
        <select
          aria-label="Change status"
          data-testid="panel-status"
          className="h-8 rounded-sm border border-border bg-surface px-2 text-ui-sm"
          value={row.status}
          onChange={(e) => onStatus(row, e.target.value as ListingStatus)}
        >
          {LISTING_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      ) : null}
      <ListingBookVisit listingId={row.id} listingCode={row.code} />
      {row.canEdit ? <Button size="sm" variant="ghost" onClick={duplicate} disabled={busy}><Copy aria-hidden /> Duplicate</Button> : null}
      {canDelete && row.canEdit ? <Button size="sm" variant="ghost" onClick={() => onDelete(row)}><Trash2 aria-hidden /> Delete</Button> : null}
    </>
  );
}

function WithDetail({ id, children }: { id: string; children: (d: ListingDetail) => React.ReactNode }) {
  const q = useQuery({ queryKey: listingDetailKey(id), queryFn: () => fetchListingDetail(id), staleTime: 15_000 });
  if (q.isPending) return <PanelLoading />;
  if (!q.data) return <p className="text-ui text-fg-muted">This listing is no longer available.</p>;
  return <>{children(q.data)}</>;
}

function Overview({ d }: { d: ListingDetail }) {
  const p = d.property;
  const rental = isRental(d.listingType);
  return (
    <>
      <div className="flex gap-3">
        <Thumb url={d.coverUrl} blur={d.coverBlur} alt={d.title} className="h-24 w-36 shrink-0" />
        <div className="min-w-0">
          <PriceTag type={d.listingType} pricePaise={d.pricePaise} rentPaise={d.rentPaiseMonthly} size="lg" />
          <div className="mt-1 flex flex-wrap gap-x-3 text-ui-sm text-fg-muted">
            <span>{configLabel(d.propertyType, d.bhk)}</span>
            <AreaTag sqft={d.carpetSqft} />
            <PerSqft paise={d.pricePerSqftPaise} />
          </div>
          {d.previousPricePaise ? (
            <p className="mt-1 text-caption text-fg-muted">Was {formatINR(d.previousPricePaise)}</p>
          ) : null}
        </div>
      </div>
      <React.Suspense fallback={null}><PriceSuggestionLazy listing={d.code} /></React.Suspense>
      <PanelSection title="Facts">
        <FactGrid
          items={[
            { label: 'Building', value: d.buildingName },
            { label: 'Wing and unit', value: [p.wing, p.unitNumber].filter(Boolean).join(' ') || null },
            { label: 'Floor', value: d.floorNumber != null ? formatFloor(d.floorNumber, p.totalFloors) : null },
            { label: 'Built-up', value: p.builtUpSqft ? `${p.builtUpSqft.toLocaleString('en-IN')} sq ft` : null },
            { label: 'Super built-up', value: p.superBuiltUpSqft ? `${p.superBuiltUpSqft.toLocaleString('en-IN')} sq ft` : null },
            { label: 'Bathrooms', value: p.bathrooms },
            { label: 'Furnishing', value: d.furnishing ? FURNISHING_LABEL[d.furnishing] : null },
            { label: 'Facing', value: p.facing ? FACING_LABEL[p.facing] : null },
            { label: 'Parking', value: p.coveredParking + p.openParking ? `${p.coveredParking} covered, ${p.openParking} open` : 'None' },
            { label: 'Building age', value: p.ageYears != null ? `${p.ageYears} yrs` : null },
            { label: 'OC', value: CERT_LABEL[p.ocStatus] },
            { label: rental ? 'Deposit' : 'Maintenance', value: rental ? (d.depositPaise ? formatINR(d.depositPaise) : null) : p.maintenancePaiseMonthly ? `${formatINR(p.maintenancePaiseMonthly)}/month` : null },
            { label: 'Available from', value: d.availableFrom ? formatDate(d.availableFrom) : null },
            { label: 'Agent', value: d.agentName },
            ...(rental ? [
              { label: 'Tenants', value: d.preferredTenants.map((t) => TENANT_LABEL[t]).join(', ') || null },
              { label: 'Pets', value: d.petPolicy ? PET_LABEL[d.petPolicy] : null },
              { label: 'Lock-in', value: d.lockInMonths ? `${d.lockInMonths} months` : null },
            ] : []),
          ]}
        />
      </PanelSection>
      {p.amenityKeys.length ? (
        <PanelSection title="Amenities">
          <Chips items={p.amenityKeys.map((k) => AMENITY_LABEL[k as keyof typeof AMENITY_LABEL] ?? k)} />
        </PanelSection>
      ) : null}
      {d.description ? (
        <PanelSection title="Description">
          <p className="whitespace-pre-line text-ui text-fg-muted">{d.description}</p>
        </PanelSection>
      ) : null}
      {d.internalNotes ? (
        <PanelSection title="Internal notes">
          <p className="whitespace-pre-line text-ui text-fg-muted">{d.internalNotes}</p>
        </PanelSection>
      ) : null}
    </>
  );
}

function MediaTab({ d }: { d: ListingDetail }) {
  return (
    <>
      <PanelSection title="Photo checklist">
        <ul className="grid grid-cols-2 gap-1.5 text-ui-sm">
          {READINESS_ITEMS.filter((i) => d.segment !== 'commercial' || !['kitchen', 'bedroom'].includes(i.key)).map((i) => (
            <li key={i.key} className={d.photoReadiness[i.key] ? 'text-fg' : 'text-fg-muted'}>
              {d.photoReadiness[i.key] ? 'Done: ' : 'Missing: '}{i.label}
            </li>
          ))}
        </ul>
      </PanelSection>
      {d.media.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {d.media.map((m) => (
            <li key={m.id} className="relative">
              <Thumb url={m.thumbUrl} blur={m.blur} alt={m.caption ?? (m.roomTag ? ROOM_TAG_LABEL[m.roomTag as keyof typeof ROOM_TAG_LABEL] : 'Photo')} className="aspect-4/3 w-full" />
              {m.isCover ? <Badge variant="brand" className="absolute left-1 top-1">Cover</Badge> : null}
              {m.roomTag ? <span className="mt-0.5 block truncate text-caption text-fg-muted">{ROOM_TAG_LABEL[m.roomTag as keyof typeof ROOM_TAG_LABEL] ?? m.roomTag}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ui text-fg-muted">No photos yet.</p>
      )}
      {d.canEdit ? (
        <Button size="sm" variant="secondary" className="mt-3" asChild>
          <Link href={`/app/listings/${d.id}#photos`}>Manage photos</Link>
        </Button>
      ) : null}
    </>
  );
}

function OwnerTab({ d }: { d: ListingDetail }) {
  if (!d.owner) return <p className="text-ui text-fg-muted">No owner linked yet. Add one from the edit screen.</p>;
  return (
    <PanelSection title="Owner">
      <FactGrid
        items={[
          { label: 'Name', value: d.owner.fullName },
          { label: 'Relation', value: d.owner.relation.replace(/_/g, ' ') },
          { label: 'Phone', value: d.owner.phone ? formatPhone(d.owner.phone) : 'Hidden for your role' },
          { label: 'Email', value: d.owner.email ?? 'Not recorded' },
          { label: 'Keys', value: d.property.keysLocation },
          { label: 'Brokerage', value: d.brokerageTerms ?? (d.brokeragePercent ? `${d.brokeragePercent}%` : d.brokerageMonths ? `${d.brokerageMonths} month rent` : null) },
        ]}
      />
      <Button size="sm" variant="link" className="mt-2 px-0" asChild>
        <Link href={`/app/owners?panel=${d.owner.contactId}`}>Open owner record</Link>
      </Button>
    </PanelSection>
  );
}

function ActivityTab({ d }: { d: ListingDetail }) {
  const events = [
    ...d.priceHistory.map((h) => ({
      at: h.at,
      text: `${h.field === 'rent' ? 'Rent' : h.field === 'deposit' ? 'Deposit' : 'Price'} changed${h.oldPaise ? ` from ${formatINR(h.oldPaise)}` : ''}${h.newPaise ? ` to ${formatINR(h.newPaise)}` : ''}`,
    })),
    ...(d.publishedAt ? [{ at: d.publishedAt, text: 'Published on the website' }] : []),
    ...(d.verifiedAt ? [{ at: d.verifiedAt, text: 'Availability verified' }] : []),
    { at: d.createdAt, text: `Listing ${d.code} created` },
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <ol className="relative space-y-3 border-l border-border pl-4">
        {events.map((e, i) => (
          <li key={i} className="text-ui">
            <span className="absolute -left-1 mt-1.5 size-2 rounded-full bg-brand-500" aria-hidden />
            <p>{e.text}</p>
            <p className="text-caption text-fg-muted">{formatDate(e.at)}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-caption text-fg-muted">Visits, calls, shares and enquiries join this timeline as those modules come online.</p>
    </>
  );
}

function DocumentsTab({ d }: { d: ListingDetail }) {
  if (!d.documents.length) {
    return <Placeholder title="No documents yet">Index II, OC, society NOC and the owner authorisation letter land here with the document vault.</Placeholder>;
  }
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {d.documents.map((doc) => (
        <li key={doc.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
          <span className="min-w-0">
            <span className="block truncate text-ui font-medium">{doc.name ?? doc.kind}</span>
            <span className="block text-caption text-fg-muted">{doc.verifiedAt ? `Verified ${formatDate(doc.verifiedAt)}` : 'Not verified'}</span>
          </span>
          <a href={doc.url} target="_blank" rel="noopener" className="text-ui-sm text-brand-700 underline-offset-2 hover:underline">Open</a>
        </li>
      ))}
    </ul>
  );
}

function PublishingTab({ d, onPublishedChange }: { d: ListingDetail; onPublishedChange: (id: string, published: boolean) => void }) {
  const qc = useQueryClient();
  const [published, setPublished] = React.useState(d.isPublished);
  const [f, setF] = React.useState({
    headline: d.headline ?? '', seoTitle: d.seoTitle ?? '', seoDescription: d.seoDescription ?? '', featured: d.featured, hideUnitNumber: d.hideUnitNumber,
  });
  const [saving, setSaving] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string | undefined>>({});

  const toggle = async (next: boolean) => {
    setPublished(next);
    const res = await setListingPublished({ id: d.id, published: next });
    if (!res.ok) {
      setPublished(!next);
      return void toast.error(res.error);
    }
    onPublishedChange(d.id, next);
    void qc.invalidateQueries({ queryKey: listingDetailKey(d.id) });
    toast.success(next ? 'Live on the website' : 'Removed from the website');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await saveWebsiteFields({ id: d.id, ...f, headline: f.headline || null, seoTitle: f.seoTitle || null, seoDescription: f.seoDescription || null });
    setSaving(false);
    if (!res.ok) {
      setErrors(Object.fromEntries(Object.entries(res.fieldErrors ?? {}).map(([k, v]) => [k, v?.[0]])));
      return void toast.error(res.error);
    }
    setErrors({});
    void qc.invalidateQueries({ queryKey: listingDetailKey(d.id) });
    toast.success('Website details saved');
  };

  const editable = d.canEdit;
  return (
    <>
      <PanelSection title="Website">
        <label className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
          <span>
            <span className="block text-ui font-medium">Show on pranjalproperties website</span>
            <span className="block text-caption text-fg-muted">
              {published && d.publishedAt ? `Live since ${formatDate(d.publishedAt)}` : 'Needs a live status, a price and at least one photo'}
            </span>
          </span>
          <Switch checked={published} onCheckedChange={toggle} disabled={!editable} aria-label="Show on website" data-testid="panel-publish" />
        </label>
        {published ? (
          <a href={`/listings/${d.slug}`} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 text-ui-sm text-brand-700 hover:underline">
            View public page <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </PanelSection>
      <form onSubmit={save} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pub-headline">Headline</Label>
          <Input id="pub-headline" value={f.headline} maxLength={120} disabled={!editable} onChange={(e) => setF({ ...f, headline: e.target.value })} aria-invalid={!!errors.headline} />
          {errors.headline ? <p className="text-caption text-danger-600">{errors.headline}</p> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pub-seo-title">Search title</Label>
          <Input id="pub-seo-title" value={f.seoTitle} maxLength={70} placeholder={d.title} disabled={!editable} onChange={(e) => setF({ ...f, seoTitle: e.target.value })} />
          <p className="text-caption text-fg-muted">{f.seoTitle.length}/70</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pub-seo-desc">Search description</Label>
          <Textarea id="pub-seo-desc" rows={3} maxLength={170} value={f.seoDescription} disabled={!editable} onChange={(e) => setF({ ...f, seoDescription: e.target.value })} />
          <p className="text-caption text-fg-muted">{f.seoDescription.length}/170</p>
        </div>
        <label className="flex items-center gap-2 text-ui">
          <input type="checkbox" className="size-4" checked={f.featured} disabled={!editable} onChange={(e) => setF({ ...f, featured: e.target.checked })} />
          Feature on the home page
        </label>
        <label className="flex items-center gap-2 text-ui">
          <input type="checkbox" className="size-4" checked={f.hideUnitNumber} disabled={!editable} onChange={(e) => setF({ ...f, hideUnitNumber: e.target.checked })} />
          Hide the unit number publicly
        </label>
        {editable ? <div><Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving' : 'Save website details'}</Button></div> : null}
      </form>
      <PanelSection title="Channels">
        {d.publications.length ? (
          <ul className="text-ui">
            {d.publications.map((p) => <li key={p.channel}>{p.channel}: {p.status}{p.publishedAt ? `, ${formatDate(p.publishedAt)}` : ''}</li>)}
          </ul>
        ) : <p className="text-ui text-fg-muted">Not published anywhere yet. Portal syndication arrives later.</p>}
      </PanelSection>
    </>
  );
}
