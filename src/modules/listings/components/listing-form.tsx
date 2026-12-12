'use client';
// Create and edit a listing on one sectioned page. Smart defaults, inline validation, autosave once saved,
// photo upload right in the flow. Target: a complete listing with photos in under 2 minutes.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, CircleAlert, Globe, Loader2, Sparkles } from 'lucide-react';
import { ListingWriterButton } from '@/modules/ai/listing-writer/writer-button';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { fairHousingError } from '@/lib/fair-housing';
import { formatINR, formatINRCompact, formatPerSqft, parseINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { changeListingStatus, createListing, setListingPublished, updateListing } from '../actions';
import {
  AMENITIES, AMENITY_LABEL, CERT_LABEL, CERT_STATUSES, FACING_LABEL, FACINGS, FURNISHING_LABEL, FURNISHINGS,
  isRental, LISTING_TYPE_LABEL, LISTING_TYPES, PET_LABEL, PET_POLICIES, PRICE_QUALIFIERS, PROPERTY_TYPE_LABEL,
  PROPERTY_TYPES, QUALIFIER_LABEL, TENANT_LABEL, TENANT_PROFILES, type ListingStatus, type ListingType, type PropertyType,
} from '../constants';
import { deriveAreas, generateTitle, pricePerSqftPaise, segmentFor } from '../service';
import type { ListingDetail, ListingFormOptions, ListingMediaItem } from '../types';
import { StatusBadge } from './listing-ui';
import { MediaManager } from './media-manager';

type Values = Record<string, unknown>;
type Errors = Record<string, string | undefined>;

const SECTIONS = [
  { id: 'basics', label: 'Basics' },
  { id: 'size', label: 'Size and layout' },
  { id: 'price', label: 'Price' },
  { id: 'photos', label: 'Photos' },
  { id: 'terms', label: 'Availability' },
  { id: 'building', label: 'Building and legal' },
  { id: 'copy', label: 'Title and description' },
  { id: 'people', label: 'Owner and agent' },
] as const;

function fromDetail(d: ListingDetail): Values {
  const p = d.property;
  return {
    listingType: d.listingType, propertyType: d.propertyType, buildingId: d.buildingId, microMarketId: d.microMarketId,
    wing: p.wing, unitNumber: p.unitNumber, floorNumber: d.floorNumber, totalFloors: p.totalFloors, bhk: d.bhk,
    bathrooms: p.bathrooms, balconies: p.balconies, carpetSqft: d.carpetSqft, builtUpSqft: p.builtUpSqft, superBuiltUpSqft: p.superBuiltUpSqft,
    facing: p.facing, view: p.view, furnishing: d.furnishing, coveredParking: p.coveredParking, openParking: p.openParking,
    ageYears: p.ageYears, ocStatus: p.ocStatus, ccStatus: p.ccStatus, address: p.address, lat: d.lat, lng: d.lng,
    maintenancePaiseMonthly: p.maintenancePaiseMonthly, propertyTaxPaiseYearly: p.propertyTaxPaiseYearly, amenityKeys: p.amenityKeys,
    keysLocation: p.keysLocation, workstations: p.workstations, cabins: p.cabins, powerLoadKw: p.powerLoadKw,
    title: d.title, description: d.description, highlights: d.highlights, pricePaise: d.pricePaise, rentPaiseMonthly: d.rentPaiseMonthly,
    depositPaise: d.depositPaise, maintenanceIncluded: d.maintenanceIncluded, priceQualifier: d.priceQualifier, brokerageTerms: d.brokerageTerms,
    brokeragePercent: d.brokeragePercent, brokerageMonths: d.brokerageMonths, availableFrom: d.availableFrom, lockInMonths: d.lockInMonths,
    preferredTenants: d.preferredTenants, petPolicy: d.petPolicy, exclusive: d.exclusive, agentUserId: d.agentUserId,
    ownerContactId: d.owner?.contactId ?? null, internalNotes: d.internalNotes, videoUrl: d.videoUrl, tourUrl: d.tourUrl, reelUrl: d.reelUrl,
  };
}

function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export function ListingForm({
  options, initial, currentUserId,
}: {
  options: ListingFormOptions;
  initial?: ListingDetail | null;
  currentUserId: string;
}) {
  const router = useRouter();
  const [id, setId] = React.useState<string | null>(initial?.id ?? null);
  const [code, setCode] = React.useState<string | null>(initial?.code ?? null);
  const [status, setStatus] = React.useState<ListingStatus>(initial?.status ?? 'draft');
  const [published, setPublished] = React.useState(initial?.isPublished ?? false);
  const [v, setV] = React.useState<Values>(() =>
    initial
      ? fromDetail(initial)
      : {
          listingType: 'rent', propertyType: 'apartment', microMarketId: options.microMarkets[0]?.id ?? null, priceQualifier: 'negotiable',
          coveredParking: 1, openParking: 0, availableFrom: todayIST(), preferredTenants: ['any'], ocStatus: 'unknown', ccStatus: 'unknown',
          agentUserId: currentUserId, amenityKeys: [], highlights: [],
        },
  );
  const [userTitle, setUserTitle] = React.useState(!!initial);
  const [errors, setErrors] = React.useState<Errors>({});
  const [saveState, setSaveState] = React.useState<'idle' | 'saving' | 'saved' | 'error'>(initial ? 'saved' : 'idle');
  const [creating, setCreating] = React.useState(false);
  const [media, setMedia] = React.useState<ListingMediaItem[]>(initial?.media ?? []);
  const [activeSection, setActiveSection] = React.useState<string>('basics');
  const pending = React.useRef<Values>({});
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = React.useRef(id);

  const type = v.listingType as ListingType;
  const ptype = v.propertyType as PropertyType;
  const rental = isRental(type);
  const commercial = segmentFor(ptype) === 'commercial';
  const mm = options.microMarkets.find((m) => m.id === v.microMarketId);
  const suggestedTitle = generateTitle({
    type, propertyType: ptype, bhk: v.bhk as number | null, carpetSqft: v.carpetSqft as number | null, microMarket: mm?.name, parentArea: mm?.parentName,
  });
  const titleShown = (v.title as string | null) || suggestedTitle;
  const psf = pricePerSqftPaise({ type, pricePaise: v.pricePaise as number | null, rentPaise: v.rentPaiseMonthly as number | null, carpetSqft: v.carpetSqft as number | null });

  // ---- saving -------------------------------------------------------------------------------

  const flush = React.useCallback(async () => {
    const listingId = idRef.current;
    const patch = pending.current;
    pending.current = {};
    if (!listingId || Object.keys(patch).length === 0) return;
    setSaveState('saving');
    const res = await updateListing({ id: listingId, patch });
    if (!res.ok) {
      setSaveState('error');
      const fe: Errors = {};
      for (const [k, msgs] of Object.entries(res.fieldErrors ?? {})) fe[k.replace(/^patch\./, '')] = msgs?.[0];
      setErrors((e) => ({ ...e, ...fe }));
      toast.error(res.error);
      return;
    }
    setSaveState('saved');
    setV((cur) => ({
      ...cur,
      carpetSqft: res.data.carpetSqft ?? cur.carpetSqft,
      builtUpSqft: res.data.builtUpSqft ?? cur.builtUpSqft,
      superBuiltUpSqft: res.data.superBuiltUpSqft ?? cur.superBuiltUpSqft,
      ...(cur.title ? {} : {}),
    }));
  }, []);

  const set = React.useCallback(
    (patch: Values, opts: { immediate?: boolean } = {}) => {
      setV((cur) => ({ ...cur, ...patch }));
      setErrors((e) => {
        const n = { ...e };
        for (const k of Object.keys(patch)) delete n[k];
        return n;
      });
      if (!idRef.current) return;
      pending.current = { ...pending.current, ...patch };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), opts.immediate ? 0 : 600);
    },
    [flush],
  );

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    void flush();
  }, [flush]);

  function clientValidate(forLive: boolean): Errors {
    const e: Errors = {};
    if (!v.microMarketId) e.microMarketId = 'Pick a locality';
    for (const k of ['title', 'description'] as const) {
      const err = fairHousingError(v[k] as string | null);
      if (err) e[k] = err;
    }
    if (forLive) {
      if (rental && !v.rentPaiseMonthly) e.rentPaiseMonthly = 'Add the monthly rent';
      if (!rental && !v.pricePaise && v.priceQualifier !== 'on_request') e.pricePaise = 'Add the price or mark it price on request';
      if (!v.carpetSqft && !v.builtUpSqft && !v.superBuiltUpSqft) e.carpetSqft = 'Add the carpet area';
    }
    return e;
  }

  function payload(): Values {
    const out: Values = {};
    for (const [k, val] of Object.entries(v)) if (val !== undefined && val !== '') out[k] = val;
    if (!userTitle && !initial) delete out.title;
    return out;
  }

  async function createDraft(): Promise<string | null> {
    if (idRef.current) return idRef.current;
    const e = clientValidate(false);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('Please check the highlighted fields');
      document.getElementById(`f-${Object.keys(e)[0]}`)?.focus();
      return null;
    }
    setCreating(true);
    const res = await createListing({ ...(payload() as Parameters<typeof createListing>[0]), status: 'draft' });
    setCreating(false);
    if (!res.ok) {
      const fe: Errors = {};
      for (const [k, msgs] of Object.entries(res.fieldErrors ?? {})) fe[k] = msgs?.[0];
      setErrors(fe);
      toast.error(res.error);
      return null;
    }
    setId(res.data.id);
    idRef.current = res.data.id;
    setCode(res.data.code);
    setSaveState('saved');
    if (!userTitle) setV((cur) => ({ ...cur, title: null }));
    window.history.replaceState(null, '', `/app/listings/${res.data.id}`);
    toast.success(`Draft ${res.data.code} saved. Add photos next.`);
    return res.data.id;
  }

  async function goLive() {
    const e = clientValidate(true);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error('A few details are missing before this can go live');
      document.getElementById(`f-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    const listingId = idRef.current ?? (await createDraft());
    if (!listingId) return;
    if (timer.current) clearTimeout(timer.current);
    await flush();
    if (status !== 'available') {
      const s = await changeListingStatus({ id: listingId, status: 'available' });
      if (!s.ok) return void toast.error(s.error);
      setStatus('available');
    }
    const p = await setListingPublished({ id: listingId, published: true });
    if (!p.ok) {
      toast.error(p.error);
      return;
    }
    setPublished(true);
    toast.success('Live on the website', { description: 'Matched leads will be alerted once matching runs.' });
    router.refresh();
  }

  async function togglePublished(next: boolean) {
    if (!idRef.current) return;
    setPublished(next);
    const res = await setListingPublished({ id: idRef.current, published: next });
    if (!res.ok) {
      setPublished(!next);
      toast.error(res.error);
    } else toast.success(next ? 'Published on the website' : 'Removed from the website');
  }

  // ---- section nav highlight ---------------------------------------------------------------------
  React.useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter((x): x is HTMLElement => !!x);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActiveSection(vis.target.id);
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // ---- field helpers ----------------------------------------------------------------------------
  const num = (k: string) => (v[k] == null ? '' : String(v[k]));
  const setNum = (k: string, raw: string, opts?: { int?: boolean }) => {
    const n = raw.trim() === '' ? null : Number(raw);
    if (n !== null && Number.isNaN(n)) return;
    set({ [k]: n === null ? null : opts?.int ? Math.round(n) : n });
  };

  function onBuilding(buildingId: string) {
    const b = options.buildings.find((x) => x.id === buildingId);
    if (!b) return set({ buildingId: null });
    const patch: Values = { buildingId: b.id, microMarketId: b.microMarketId };
    if (v.totalFloors == null && b.totalFloors) patch.totalFloors = b.totalFloors;
    if (v.ageYears == null && b.ageYears != null) patch.ageYears = b.ageYears;
    if ((v.ocStatus ?? 'unknown') === 'unknown' && b.ocStatus !== 'unknown') patch.ocStatus = b.ocStatus;
    if (!(v.amenityKeys as string[] | undefined)?.length && b.amenityKeys.length) patch.amenityKeys = b.amenityKeys;
    if (v.lat == null && b.lat != null) {
      patch.lat = b.lat;
      patch.lng = b.lng;
    }
    if (!v.address && b.address) patch.address = b.address;
    set(patch, { immediate: true });
  }

  function onCarpet(raw: string) {
    const n = raw.trim() === '' ? null : Number(raw);
    if (n !== null && Number.isNaN(n)) return;
    const a = deriveAreas({ carpet: n });
    set(n === null ? { carpetSqft: null } : { carpetSqft: n, builtUpSqft: v.builtUpSqft ?? a.builtUp, superBuiltUpSqft: v.superBuiltUpSqft ?? a.superBuiltUp });
  }

  const buildingsByMm = React.useMemo(() => {
    const groups = new Map<string, ListingFormOptions['buildings']>();
    for (const b of options.buildings) {
      const k = options.microMarkets.find((m) => m.id === b.microMarketId)?.name ?? 'Other';
      groups.set(k, [...(groups.get(k) ?? []), b]);
    }
    return [...groups.entries()];
  }, [options]);

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-8 px-4 pb-32 md:px-6">
      <nav aria-label="Form sections" className="sticky top-20 hidden h-fit w-48 shrink-0 lg:block">
        <ul className="flex flex-col gap-0.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className={cn(
                  'block rounded-sm px-3 py-1.5 text-ui text-fg-muted hover:bg-neutral-50 hover:text-fg dark:hover:bg-surface-raised',
                  activeSection === s.id && 'bg-brand-50 font-medium text-brand-700 dark:bg-surface-raised dark:text-fg',
                )}
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <form className="min-w-0 flex-1" onSubmit={(e) => e.preventDefault()} noValidate aria-label={id ? 'Edit listing' : 'New listing'}>
        {/* header */}
        <div className="sticky top-0 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b border-border bg-canvas/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 dark:bg-surface/95">
          <Button asChild variant="ghost" size="icon-sm" aria-label="Back to listings">
            <Link href="/app/listings">
              <ArrowLeft />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-h3 font-bold" data-testid="form-title">
              {titleShown}
            </h1>
            <p className="flex items-center gap-2 text-ui-sm text-fg-muted">
              {code ? <span className="font-medium tabular-nums">{code}</span> : null}
              {id ? <StatusBadge status={status} /> : null}
              <SaveIndicator state={saveState} saved={!!id} />
            </p>
          </div>
          {id ? (
            <label className="flex items-center gap-2 text-ui">
              <Switch checked={published} onCheckedChange={(c) => void togglePublished(c)} aria-label="Show on website" data-testid="publish-switch" />
              <span className="max-sm:sr-only">Website</span>
            </label>
          ) : (
            <Button type="button" variant="secondary" onClick={() => void createDraft()} disabled={creating} data-testid="save-draft">
              {creating ? <Loader2 className="animate-spin" /> : null}
              Save draft
            </Button>
          )}
          {!published ? (
            <Button type="button" onClick={() => void goLive()} data-testid="go-live">
              <Globe />
              Make it live
            </Button>
          ) : null}
        </div>

        <Section id="basics" title="Basics" description="What is it, and where?">
          <ChipGroup
            label="Purpose"
            name="listingType"
            options={LISTING_TYPES.map((t) => ({ value: t, label: LISTING_TYPE_LABEL[t] }))}
            value={type}
            onChange={(val) => set({ listingType: val }, { immediate: true })}
          />
          <ChipGroup
            label="Property type"
            name="propertyType"
            options={PROPERTY_TYPES.map((t) => ({ value: t, label: PROPERTY_TYPE_LABEL[t] }))}
            value={ptype}
            onChange={(val) => set({ propertyType: val }, { immediate: true })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <F id="buildingId" label="Building or society" hint="Picking a building fills locality, floors, age and amenities" error={errors.buildingId}>
              <select id="f-buildingId" className={selectCls} value={(v.buildingId as string) ?? ''} onChange={(e) => onBuilding(e.target.value)}>
                <option value="">Independent or not listed</option>
                {buildingsByMm.map(([g, bs]) => (
                  <optgroup key={g} label={g}>
                    {bs.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </F>
            <F id="microMarketId" label="Locality" error={errors.microMarketId}>
              <select id="f-microMarketId" className={selectCls} value={(v.microMarketId as string) ?? ''} onChange={(e) => set({ microMarketId: e.target.value || null }, { immediate: true })} aria-invalid={!!errors.microMarketId}>
                <option value="">Pick a locality</option>
                {options.microMarkets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.parentName ? `${m.name}, ${m.parentName}` : m.name}
                  </option>
                ))}
              </select>
            </F>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <F id="wing" label="Wing">
              <Input id="f-wing" value={(v.wing as string) ?? ''} onChange={(e) => set({ wing: e.target.value })} maxLength={20} />
            </F>
            <F id="unitNumber" label="Unit no." hint="Private, never shown publicly">
              <Input id="f-unitNumber" value={(v.unitNumber as string) ?? ''} onChange={(e) => set({ unitNumber: e.target.value })} maxLength={20} />
            </F>
            <F id="floorNumber" label="Floor">
              <Input id="f-floorNumber" inputMode="numeric" value={num('floorNumber')} onChange={(e) => setNum('floorNumber', e.target.value, { int: true })} />
            </F>
            <F id="totalFloors" label="Total floors">
              <Input id="f-totalFloors" inputMode="numeric" value={num('totalFloors')} onChange={(e) => setNum('totalFloors', e.target.value, { int: true })} />
            </F>
          </div>
        </Section>

        <Section id="size" title="Size and layout">
          {!commercial ? (
            <ChipGroup
              label="BHK"
              name="bhk"
              options={[1, 1.5, 2, 2.5, 3, 3.5, 4, 5].map((b) => ({ value: String(b), label: b === 5 ? '5+' : `${b}` }))}
              value={v.bhk == null ? '' : String(v.bhk)}
              onChange={(val) => set({ bhk: Number(val) }, { immediate: true })}
            />
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="carpetSqft" label="Carpet area (sq ft)" hint="RERA carpet. Built-up fills in, edit if known." error={errors.carpetSqft}>
              <Input id="f-carpetSqft" inputMode="decimal" value={num('carpetSqft')} onChange={(e) => onCarpet(e.target.value)} aria-invalid={!!errors.carpetSqft} />
            </F>
            <F id="builtUpSqft" label="Built-up (sq ft)">
              <Input id="f-builtUpSqft" inputMode="decimal" value={num('builtUpSqft')} onChange={(e) => setNum('builtUpSqft', e.target.value)} />
            </F>
            <F id="superBuiltUpSqft" label="Super built-up (sq ft)">
              <Input id="f-superBuiltUpSqft" inputMode="decimal" value={num('superBuiltUpSqft')} onChange={(e) => setNum('superBuiltUpSqft', e.target.value)} />
            </F>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            {!commercial ? (
              <>
                <F id="bathrooms" label="Bathrooms">
                  <Input id="f-bathrooms" inputMode="numeric" value={num('bathrooms')} onChange={(e) => setNum('bathrooms', e.target.value, { int: true })} />
                </F>
                <F id="balconies" label="Balconies">
                  <Input id="f-balconies" inputMode="numeric" value={num('balconies')} onChange={(e) => setNum('balconies', e.target.value, { int: true })} />
                </F>
              </>
            ) : (
              <>
                <F id="workstations" label="Workstations">
                  <Input id="f-workstations" inputMode="numeric" value={num('workstations')} onChange={(e) => setNum('workstations', e.target.value, { int: true })} />
                </F>
                <F id="cabins" label="Cabins">
                  <Input id="f-cabins" inputMode="numeric" value={num('cabins')} onChange={(e) => setNum('cabins', e.target.value, { int: true })} />
                </F>
              </>
            )}
            <F id="coveredParking" label="Covered parking">
              <Input id="f-coveredParking" inputMode="numeric" value={num('coveredParking')} onChange={(e) => setNum('coveredParking', e.target.value, { int: true })} />
            </F>
            <F id="openParking" label="Open parking">
              <Input id="f-openParking" inputMode="numeric" value={num('openParking')} onChange={(e) => setNum('openParking', e.target.value, { int: true })} />
            </F>
          </div>
          <ChipGroup
            label="Furnishing"
            name="furnishing"
            options={FURNISHINGS.filter((f) => (commercial ? true : !['bare_shell', 'warm_shell', 'plug_and_play'].includes(f))).map((f) => ({ value: f, label: FURNISHING_LABEL[f] }))}
            value={(v.furnishing as string) ?? ''}
            onChange={(val) => set({ furnishing: val }, { immediate: true })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <F id="facing" label="Facing">
              <select id="f-facing" className={selectCls} value={(v.facing as string) ?? ''} onChange={(e) => set({ facing: e.target.value || null }, { immediate: true })}>
                <option value="">Not specified</option>
                {FACINGS.map((f) => (
                  <option key={f} value={f}>
                    {FACING_LABEL[f]}
                  </option>
                ))}
              </select>
            </F>
            <F id="view" label="View">
              <Input id="f-view" placeholder="Sea view, garden view" value={(v.view as string) ?? ''} onChange={(e) => set({ view: e.target.value })} maxLength={120} />
            </F>
          </div>
          {commercial ? (
            <F id="powerLoadKw" label="Power load (kW)">
              <Input id="f-powerLoadKw" inputMode="decimal" value={num('powerLoadKw')} onChange={(e) => setNum('powerLoadKw', e.target.value)} className="sm:max-w-48" />
            </F>
          ) : null}
        </Section>

        <Section id="price" title="Price" description={psf ? `Works out to ${formatPerSqft(psf)} on carpet` : undefined}>
          {rental ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Money id="rentPaiseMonthly" label="Rent per month" value={v.rentPaiseMonthly as number | null} onChange={(p) => set({ rentPaiseMonthly: p })} error={errors.rentPaiseMonthly} placeholder="85k" />
              <Money id="depositPaise" label="Deposit" value={v.depositPaise as number | null} onChange={(p) => set({ depositPaise: p })} placeholder="3 lakh"
                hint={v.rentPaiseMonthly ? `${Math.round(((v.depositPaise as number) || 0) / (v.rentPaiseMonthly as number))} months of rent` : undefined} />
              <Money id="maintenancePaiseMonthly" label="Maintenance per month" value={v.maintenancePaiseMonthly as number | null} onChange={(p) => set({ maintenancePaiseMonthly: p })} placeholder="6k" />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <Money id="pricePaise" label="Price" value={v.pricePaise as number | null} onChange={(p) => set({ pricePaise: p })} error={errors.pricePaise} placeholder="2.4 cr" />
              <Money id="maintenancePaiseMonthly" label="Maintenance per month" value={v.maintenancePaiseMonthly as number | null} onChange={(p) => set({ maintenancePaiseMonthly: p })} placeholder="8k" />
              <Money id="propertyTaxPaiseYearly" label="Property tax per year" value={v.propertyTaxPaiseYearly as number | null} onChange={(p) => set({ propertyTaxPaiseYearly: p })} />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="priceQualifier" label="Price terms">
              <select id="f-priceQualifier" className={selectCls} value={(v.priceQualifier as string) ?? 'negotiable'} onChange={(e) => set({ priceQualifier: e.target.value }, { immediate: true })}>
                {PRICE_QUALIFIERS.map((q) => (
                  <option key={q} value={q}>
                    {QUALIFIER_LABEL[q]}
                  </option>
                ))}
              </select>
            </F>
            {rental ? (
              <F id="maintenanceIncluded" label="Maintenance">
                <select id="f-maintenanceIncluded" className={selectCls} value={v.maintenanceIncluded == null ? '' : v.maintenanceIncluded ? 'yes' : 'no'} onChange={(e) => set({ maintenanceIncluded: e.target.value === '' ? null : e.target.value === 'yes' }, { immediate: true })}>
                  <option value="">Not specified</option>
                  <option value="yes">Included in rent</option>
                  <option value="no">Paid separately</option>
                </select>
              </F>
            ) : null}
            <F id="brokerageTerms" label="Brokerage terms" hint="Internal unless shown on the website">
              <Input id="f-brokerageTerms" placeholder={rental ? 'One month rent from each side' : '1 percent from each side'} value={(v.brokerageTerms as string) ?? ''} onChange={(e) => set({ brokerageTerms: e.target.value })} maxLength={300} />
            </F>
          </div>
        </Section>

        <Section id="photos" title="Photos" description={id ? 'Drag to reorder. The first photo or the starred one is the cover.' : 'Saving a draft happens automatically when you add the first photo.'}>
          <MediaManager listingId={id} segment={commercial ? 'commercial' : 'residential'} initial={media} ensureListing={createDraft} onChange={setMedia} />
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="videoUrl" label="Video link" error={errors.videoUrl}>
              <Input id="f-videoUrl" type="url" placeholder="YouTube or Drive link" value={(v.videoUrl as string) ?? ''} onChange={(e) => set({ videoUrl: e.target.value || null })} />
            </F>
            <F id="reelUrl" label="Instagram reel" error={errors.reelUrl}>
              <Input id="f-reelUrl" type="url" value={(v.reelUrl as string) ?? ''} onChange={(e) => set({ reelUrl: e.target.value || null })} />
            </F>
            <F id="tourUrl" label="360 tour" error={errors.tourUrl}>
              <Input id="f-tourUrl" type="url" value={(v.tourUrl as string) ?? ''} onChange={(e) => set({ tourUrl: e.target.value || null })} />
            </F>
          </div>
        </Section>

        <Section id="terms" title="Availability">
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="availableFrom" label="Available from">
              <Input id="f-availableFrom" type="date" value={(v.availableFrom as string) ?? ''} onChange={(e) => set({ availableFrom: e.target.value || null })} />
            </F>
            {rental ? (
              <F id="lockInMonths" label="Lock-in (months)">
                <Input id="f-lockInMonths" inputMode="numeric" value={num('lockInMonths')} onChange={(e) => setNum('lockInMonths', e.target.value, { int: true })} />
              </F>
            ) : null}
            <label className="flex items-center gap-2 self-end pb-2 text-ui">
              <Switch checked={!!v.exclusive} onCheckedChange={(c) => set({ exclusive: c }, { immediate: true })} />
              Exclusive mandate
            </label>
          </div>
          {rental ? (
            <>
              <MultiChips
                label="Suitable for"
                hint="Neutral options only. Preferences about religion, community, diet or marital status are not allowed."
                options={TENANT_PROFILES.map((t) => ({ value: t, label: TENANT_LABEL[t] }))}
                value={(v.preferredTenants as string[]) ?? []}
                onChange={(val) => set({ preferredTenants: val }, { immediate: true })}
              />
              <ChipGroup
                label="Pets"
                name="petPolicy"
                options={PET_POLICIES.map((p) => ({ value: p, label: PET_LABEL[p] }))}
                value={(v.petPolicy as string) ?? ''}
                onChange={(val) => set({ petPolicy: val }, { immediate: true })}
              />
            </>
          ) : null}
        </Section>

        <Section id="building" title="Building and legal">
          <div className="grid gap-4 sm:grid-cols-3">
            <F id="ageYears" label="Building age (years)">
              <Input id="f-ageYears" inputMode="numeric" value={num('ageYears')} onChange={(e) => setNum('ageYears', e.target.value, { int: true })} />
            </F>
            <F id="ocStatus" label="OC (occupancy certificate)">
              <select id="f-ocStatus" className={selectCls} value={(v.ocStatus as string) ?? 'unknown'} onChange={(e) => set({ ocStatus: e.target.value }, { immediate: true })}>
                {CERT_STATUSES.map((c) => (
                  <option key={c} value={c}>
                    {CERT_LABEL[c]}
                  </option>
                ))}
              </select>
            </F>
            <F id="ccStatus" label="CC (commencement certificate)">
              <select id="f-ccStatus" className={selectCls} value={(v.ccStatus as string) ?? 'unknown'} onChange={(e) => set({ ccStatus: e.target.value }, { immediate: true })}>
                {CERT_STATUSES.map((c) => (
                  <option key={c} value={c}>
                    {CERT_LABEL[c]}
                  </option>
                ))}
              </select>
            </F>
          </div>
          <MultiChips
            label="Amenities"
            options={AMENITIES.map((a) => ({ value: a, label: AMENITY_LABEL[a] }))}
            value={(v.amenityKeys as string[]) ?? []}
            onChange={(val) => set({ amenityKeys: val }, { immediate: true })}
          />
          <F id="address" label="Address" hint="Shown only as the locality on the website">
            <Input id="f-address" value={(v.address as string) ?? ''} onChange={(e) => set({ address: e.target.value })} maxLength={300} />
          </F>
        </Section>

        <Section id="copy" title="Title and description">
          <F id="title" label="Title" error={errors.title} hint={!v.title ? `Suggested: ${suggestedTitle}` : undefined}>
            <div className="flex gap-2">
              <Input
                id="f-title"
                placeholder={suggestedTitle}
                value={(v.title as string) ?? ''}
                onChange={(e) => {
                  setUserTitle(!!e.target.value);
                  set({ title: e.target.value || null });
                }}
                maxLength={140}
                aria-invalid={!!errors.title}
              />
              <Button type="button" variant="secondary" onClick={() => { setUserTitle(false); set({ title: null }, { immediate: true }); }} title="Use the suggested title">
                <Sparkles />
                <span className="max-sm:sr-only">Suggest</span>
              </Button>
            </div>
          </F>
          <F id="description" label="Description" error={errors.description ?? fairHousingError(v.description as string) ?? undefined} hint="Write what a visitor would want to know. Keep it factual.">
            <Textarea id="f-description" rows={5} value={(v.description as string) ?? ''} onChange={(e) => set({ description: e.target.value || null })} maxLength={5000} aria-invalid={!!errors.description} />
          </F>
          <ListingWriterButton
            listingId={id ?? null}
            onUse={(c) => {
              setUserTitle(true);
              set({ title: c.title, description: c.description, highlights: c.highlights }, { immediate: true });
            }}
          />
        </Section>

        <Section id="people" title="Owner and agent">
          <div className="grid gap-4 sm:grid-cols-2">
            <F id="ownerContactId" label="Owner or landlord" hint={id ? 'Change owners from the Owners screen' : undefined}>
              <select id="f-ownerContactId" className={selectCls} value={(v.ownerContactId as string) ?? ''} disabled={!!id} onChange={(e) => setV((c) => ({ ...c, ownerContactId: e.target.value || null }))}>
                <option value="">Add later</option>
                {options.owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.fullName}
                    {o.phone ? ` (${o.phone})` : ''}
                  </option>
                ))}
              </select>
            </F>
            <F id="agentUserId" label="Listing agent">
              <select id="f-agentUserId" className={selectCls} value={(v.agentUserId as string) ?? ''} onChange={(e) => set({ agentUserId: e.target.value || null }, { immediate: true })}>
                {options.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName}
                  </option>
                ))}
              </select>
            </F>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <F id="keysLocation" label="Keys">
              <Input id="f-keysLocation" placeholder="With owner, office drawer 3" value={(v.keysLocation as string) ?? ''} onChange={(e) => set({ keysLocation: e.target.value })} maxLength={200} />
            </F>
            <F id="internalNotes" label="Internal notes" hint="Only your team sees this">
              <Textarea id="f-internalNotes" rows={2} value={(v.internalNotes as string) ?? ''} onChange={(e) => set({ internalNotes: e.target.value || null })} maxLength={5000} />
            </F>
          </div>
        </Section>

        {!id ? (
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="secondary" onClick={() => void createDraft()} disabled={creating}>
              Save draft
            </Button>
            <Button type="button" onClick={() => void goLive()}>
              <Globe />
              Make it live
            </Button>
          </div>
        ) : null}
        {media.length && !published ? (
          <p className="mt-4 text-ui-sm text-fg-muted">
            Price shown on the website: {rental ? (v.rentPaiseMonthly ? `${formatINRCompact(v.rentPaiseMonthly as number)}/month` : 'not set') : v.pricePaise ? formatINR(v.pricePaise as number) : 'not set'}
          </p>
        ) : null}
      </form>
    </div>
  );
}

// ---- small building blocks ---------------------------------------------------------------------

const selectCls =
  'flex h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60 aria-invalid:border-danger max-md:h-11';

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mb-6 scroll-mt-24 rounded-lg border border-border bg-surface p-4 shadow-xs md:p-5">
      <h2 id={`${id}-h`} className="font-display text-h4 font-bold">
        {title}
      </h2>
      {description ? <p className="mt-0.5 text-ui-sm text-fg-muted">{description}</p> : null}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function F({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={`f-${id}`}>{label}</Label>
      {children}
      {error ? (
        <p role="alert" className="flex items-start gap-1 text-ui-sm text-danger-text" data-testid={`error-${id}`}>
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p className="text-caption text-fg-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function Money({
  id, label, value, onChange, error, hint, placeholder,
}: { id: string; label: string; value: number | null; onChange: (paise: number | null) => void; error?: string; hint?: string; placeholder?: string }) {
  const [text, setText] = React.useState(value ? String(value / 100) : '');
  const [focused, setFocused] = React.useState(false);
  const parsed = text.trim() ? parseINR(text) : null;
  const preview = parsed ? formatINR(parsed) : null;
  return (
    <F id={id} label={label} error={error ?? (text.trim() && parsed == null ? 'Use numbers like 85000, 85k, 1.2 cr' : undefined)} hint={focused && preview ? preview : hint}>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ui text-fg-muted">₹</span>
        <Input
          id={`f-${id}`}
          inputMode="decimal"
          className="pl-7 tabular-nums"
          placeholder={placeholder}
          value={focused ? text : value ? new Intl.NumberFormat('en-IN').format(value / 100) : text}
          onFocus={() => {
            setFocused(true);
            setText(value ? String(value / 100) : '');
          }}
          onChange={(e) => {
            setText(e.target.value);
            const p = e.target.value.trim() ? parseINR(e.target.value) : null;
            if (p !== null || !e.target.value.trim()) onChange(p);
          }}
          onBlur={() => setFocused(false)}
          aria-invalid={!!error}
        />
      </div>
    </F>
  );
}

function ChipGroup({
  label, name, options, value, onChange,
}: { label: string; name: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-ui font-medium">{label}</legend>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              data-name={name}
              onClick={() => onChange(o.value)}
              className={cn(
                'press inline-flex h-9 items-center gap-1 rounded-full border px-3.5 text-ui transition-colors duration-(--duration-micro) focus-visible:outline-2 focus-visible:outline-ring max-md:h-11',
                on ? 'border-primary bg-brand-50 font-medium text-brand-700 dark:bg-surface-raised dark:text-fg' : 'border-border bg-surface hover:border-neutral-400',
              )}
            >
              {on ? <Check className="size-3.5" aria-hidden /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function MultiChips({
  label, hint, options, value, onChange,
}: { label: string; hint?: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-ui font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
              className={cn(
                'press inline-flex h-8 items-center gap-1 rounded-full border px-3 text-ui-sm transition-colors duration-(--duration-micro) focus-visible:outline-2 focus-visible:outline-ring max-md:h-11',
                on ? 'border-primary bg-brand-50 font-medium text-brand-700 dark:bg-surface-raised dark:text-fg' : 'border-border bg-surface hover:border-neutral-400',
              )}
            >
              {on ? <Check className="size-3" aria-hidden /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
      {hint ? <p className="text-caption text-fg-muted">{hint}</p> : null}
    </fieldset>
  );
}

function SaveIndicator({ state, saved }: { state: 'idle' | 'saving' | 'saved' | 'error'; saved: boolean }) {
  if (!saved) return <span>Not saved yet</span>;
  if (state === 'saving') return <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" aria-hidden />Saving</span>;
  if (state === 'error') return <Badge variant="danger">Not saved</Badge>;
  return <span className="flex items-center gap-1" data-testid="saved"><Check className="size-3 text-success" aria-hidden />Saved</span>;
}

