'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, FileSignature, Home, Link2, Pencil, Plus, Unlink, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { ImportDialog } from '@/modules/imports/components';
import { DataTable, DetailPanel, FactGrid, PanelSection, useDetailPanel, type DataColumn, type FilterDef } from '@/components/app/data';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatPhone } from '@/lib/format';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { ListingMiniList, num, PanelLoading, Placeholder } from '@/modules/buildings/components/pms-ui';
import type { PmsOptions } from '@/modules/micro-markets/queries';
import {
  archiveOwner, createMandate, createOwner, fetchOwnerDetail, fetchPropertyPickList, linkProperty, restoreOwner, unlinkProperty, updateMandate, updateOwner,
} from '@/modules/owners/actions';
import type { OwnerMandate, OwnerRow } from '@/modules/owners/queries';
import {
  FURNISHING_LABELS, FURNISHINGS, MANDATE_KIND_LABELS, MANDATE_KINDS, MANDATE_STATUS_LABELS, MANDATE_STATUSES, OWNER_RELATIONS, OWNER_ROLES,
  PROPERTY_TYPE_LABELS, PROPERTY_TYPES, RELATION_LABELS,
} from '@/modules/owners/schema';

const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
const daysUntil = (iso: string | null) => (iso ? Math.ceil((Date.parse(iso) - Date.now()) / DAY) : null);
const showPhone = (p: string | null) => (p ? (p.startsWith('+') && !p.includes('X') && !p.includes('•') ? formatPhone(p) : p) : null);
const ROLE_LABEL: Record<string, string> = { owner: 'Owner', landlord: 'Landlord' };

type OwnerDraft = {
  id?: string;
  fullName: string;
  primaryPhone: string;
  primaryEmail: string;
  roles: (typeof OWNER_ROLES)[number][];
  language: '' | 'en' | 'hi' | 'mr';
  isNri: boolean;
  city: string;
  notes: string;
  ownerUserId: string;
};

type MandateDraft = {
  id?: string;
  ownerContactId: string;
  propertyId: string;
  kind: (typeof MANDATE_KINDS)[number];
  status: (typeof MANDATE_STATUSES)[number];
  startDate: string;
  endDate: string;
  commissionPercent: string;
  commissionMonths: string;
  commissionTerms: string;
};

type PropertyDraft = {
  ownerContactId: string;
  mode: 'existing' | 'new';
  relation: (typeof OWNER_RELATIONS)[number];
  propertyId: string;
  buildingId: string;
  microMarketId: string;
  propertyType: (typeof PROPERTY_TYPES)[number];
  segment: 'residential' | 'commercial';
  wing: string;
  unitNumber: string;
  floorNumber: string;
  bhk: string;
  carpetSqft: string;
  furnishing: '' | (typeof FURNISHINGS)[number];
};

function plusMonths(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function commissionLabel(m: Pick<OwnerMandate, 'commissionPercent' | 'commissionMonths' | 'commissionTerms'>): string {
  const parts: string[] = [];
  if (m.commissionPercent != null) parts.push(`${m.commissionPercent}% of deal value`);
  if (m.commissionMonths != null) parts.push(`${m.commissionMonths} month${m.commissionMonths === 1 ? '' : 's'} rent`);
  if (m.commissionTerms) parts.push(m.commissionTerms);
  return parts.join(', ') || 'Not recorded';
}

export function OwnersClient({
  rows, options, currentUserId, canCreate, canEdit, canDelete, canCreateProperty,
}: {
  rows: OwnerRow[];
  options: PmsOptions;
  currentUserId: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canCreateProperty: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const panel = useDetailPanel();
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [ownerDraft, setOwnerDraft] = React.useState<OwnerDraft | null>(null);
  const [mandateDraft, setMandateDraft] = React.useState<MandateDraft | null>(null);
  const [propDraft, setPropDraft] = React.useState<PropertyDraft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();
  const visibleRows = React.useMemo(() => rows.filter((r) => !hidden.has(r.id)), [rows, hidden]);
  const current = visibleRows.find((r) => r.id === panel.panelId) ?? null;

  const refreshOwner = (id: string) => {
    void qc.invalidateQueries({ queryKey: ['owner-detail', id] });
    router.refresh();
  };

  const columns = React.useMemo<DataColumn<OwnerRow>[]>(
    () => [
      {
        id: 'name', header: 'Owner', width: 'minmax(220px,2fr)', value: (r) => r.fullName,
        cell: (r) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg"><UserRound className="size-4" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.fullName}</span>
              <span className="block truncate text-ui-sm tabular-nums text-fg-muted">{showPhone(r.primaryPhone) ?? 'No phone'}</span>
            </span>
          </span>
        ),
      },
      { id: 'roles', header: 'Role', width: '150px', hideBelow: 'md', value: (r) => r.roles.filter((x) => x in ROLE_LABEL).map((x) => ROLE_LABEL[x]).join(', '),
        cell: (r) => <span className="flex flex-wrap gap-1">{r.roles.filter((x) => x in ROLE_LABEL).map((x) => <Badge key={x} variant={x === 'landlord' ? 'info' : 'brand'}>{ROLE_LABEL[x]}</Badge>)}{r.isNri ? <Badge variant="accent">NRI</Badge> : null}</span> },
      { id: 'properties', header: 'Properties', width: '100px', align: 'right', value: (r) => r.propertiesCount },
      { id: 'listings', header: 'Live listings', width: '110px', align: 'right', hideBelow: 'sm', value: (r) => r.liveListings },
      { id: 'mandates', header: 'Mandates', width: '100px', align: 'right', hideBelow: 'md', value: (r) => r.activeMandates },
      {
        id: 'mandateEnd', header: 'Mandate ends', width: '130px', hideBelow: 'lg', value: (r) => r.nextMandateEnd,
        cell: (r) => {
          const d = daysUntil(r.nextMandateEnd);
          if (d === null) return <span className="text-fg-subtle">None active</span>;
          return <span className={d <= 30 ? 'font-medium text-warning-700 dark:text-warning-300' : undefined}>{formatDate(r.nextMandateEnd!)}</span>;
        },
      },
      { id: 'agent', header: 'Agent', width: '140px', hideBelow: 'lg', value: (r) => r.ownerUserName },
    ],
    [],
  );

  const filters = React.useMemo<FilterDef<OwnerRow>[]>(
    () => [
      { id: 'role', label: 'Role', kind: 'select', options: OWNER_ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r]! })), test: (r, v) => r.roles.includes(v as string) },
      { id: 'mandate', label: 'Has active mandate', kind: 'boolean', test: (r, v) => (r.activeMandates > 0) === v },
      { id: 'ending', label: 'Mandate ending in 30 days', kind: 'boolean', test: (r, v) => { const d = daysUntil(r.nextMandateEnd); return (d !== null && d <= 30) === v; } },
      { id: 'nri', label: 'NRI', kind: 'boolean', test: (r, v) => r.isNri === v },
      { id: 'agent', label: 'Agent', kind: 'multi', options: options.agents.map((a) => ({ value: a.id, label: a.name })), test: (r, v) => (v as string[]).includes(r.ownerUserId ?? '') },
    ],
    [options.agents],
  );

  const saveOwner = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerDraft) return;
    const d = ownerDraft;
    const payload = {
      fullName: d.fullName, primaryPhone: d.primaryPhone, primaryEmail: d.primaryEmail, roles: d.roles, language: d.language || null, isNri: d.isNri,
      city: d.city, notes: d.notes, ownerUserId: d.ownerUserId || null,
    };
    startTransition(async () => {
      let res;
      if (d.id) {
        res = await updateOwner({ ...payload, id: d.id });
        if (res.ok) toast.success(`Saved ${d.fullName}`);
      } else {
        const created = await createOwner(payload);
        if (created.ok) {
          if (created.data.existing) toast.success(`${created.data.fullName} already exists with this number. Marked as ${d.roles.map((r) => ROLE_LABEL[r]?.toLowerCase()).join(' and ')}.`);
          else toast.success(`Added ${d.fullName}`);
        }
        res = created;
      }
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      setOwnerDraft(null);
      router.refresh();
      if (!d.id) panel.open(res.data.id);
      else void qc.invalidateQueries({ queryKey: ['owner-detail', d.id] });
    });
  };

  const archive = (o: OwnerRow) => {
    setHidden((s) => new Set(s).add(o.id));
    panel.close();
    startTransition(async () => {
      const res = await archiveOwner({ id: o.id });
      if (!res.ok) {
        setHidden((s) => { const n = new Set(s); n.delete(o.id); return n; });
        toast.error(res.error);
        return;
      }
      toast(`Archived ${o.fullName}`, {
        duration: 6000,
        action: { label: 'Undo', onClick: async () => {
          const undo = await restoreOwner({ id: o.id });
          if (undo.ok) { setHidden((s) => { const n = new Set(s); n.delete(o.id); return n; }); router.refresh(); } else toast.error(undo.error);
        } },
      });
      router.refresh();
    });
  };

  const saveMandate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mandateDraft) return;
    const d = mandateDraft;
    const payload = {
      ownerContactId: d.ownerContactId, propertyId: d.propertyId, kind: d.kind, status: d.status, startDate: d.startDate, endDate: d.endDate,
      commissionPercent: num(d.commissionPercent), commissionMonths: num(d.commissionMonths), commissionTerms: d.commissionTerms,
    };
    startTransition(async () => {
      const res = d.id ? await updateMandate({ ...payload, id: d.id }) : await createMandate(payload);
      if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
      toast.success(d.id ? 'Mandate saved' : 'Mandate added');
      setMandateDraft(null);
      refreshOwner(d.ownerContactId);
    });
  };

  const saveProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!propDraft) return;
    const d = propDraft;
    const payload = d.mode === 'existing'
      ? { ownerContactId: d.ownerContactId, relation: d.relation, propertyId: d.propertyId || null, property: null }
      : {
          ownerContactId: d.ownerContactId, relation: d.relation, propertyId: null,
          property: {
            buildingId: d.buildingId || null, microMarketId: d.microMarketId, propertyType: d.propertyType, segment: d.segment, wing: d.wing, unitNumber: d.unitNumber,
            floorNumber: num(d.floorNumber), bhk: num(d.bhk), carpetSqft: num(d.carpetSqft), furnishing: d.furnishing || null,
          },
        };
    startTransition(async () => {
      const res = await linkProperty(payload);
      if (!res.ok) {
        const fe = res.fieldErrors ?? {};
        // Nested property errors arrive as "property.carpetSqft"; flatten for the form.
        setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [k.replace(/^property\./, ''), v])));
        toast.error(res.error);
        return;
      }
      toast.success(d.mode === 'new' ? 'Property added to owner' : 'Property linked');
      setPropDraft(null);
      refreshOwner(d.ownerContactId);
    });
  };

  const unlink = (ownerId: string, propertyId: string) => {
    startTransition(async () => {
      const res = await unlinkProperty({ ownerContactId: ownerId, propertyId });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success('Property unlinked');
      refreshOwner(ownerId);
    });
  };

  const newOwner = (): OwnerDraft => ({
    fullName: '', primaryPhone: '', primaryEmail: '', roles: ['owner'], language: '', isNri: false, city: 'Mumbai', notes: '', ownerUserId: currentUserId,
  });
  const editOwner = (o: OwnerRow): OwnerDraft => ({
    id: o.id, fullName: o.fullName, primaryPhone: o.primaryPhone ?? '', primaryEmail: o.primaryEmail ?? '',
    roles: o.roles.filter((r): r is OwnerDraft['roles'][number] => (OWNER_ROLES as readonly string[]).includes(r)),
    language: (o.language as OwnerDraft['language']) ?? '', isNri: o.isNri, city: o.city ?? '', notes: o.notes ?? '', ownerUserId: o.ownerUserId ?? '',
  });
  const openMandate = (ownerId: string, propertyId: string, m?: OwnerMandate) => {
    setErrors({});
    const start = today();
    setMandateDraft(m
      ? { id: m.id, ownerContactId: ownerId, propertyId: m.propertyId, kind: m.kind, status: m.status, startDate: m.startDate ?? start, endDate: m.endDate ?? plusMonths(start, 3),
          commissionPercent: m.commissionPercent?.toString() ?? '', commissionMonths: m.commissionMonths?.toString() ?? '', commissionTerms: m.commissionTerms ?? '' }
      : { ownerContactId: ownerId, propertyId, kind: 'exclusive', status: 'active', startDate: start, endDate: plusMonths(start, 3), commissionPercent: '', commissionMonths: '1', commissionTerms: '' });
  };
  const openProperty = (ownerId: string) => {
    setErrors({});
    setPropDraft({
      ownerContactId: ownerId, mode: 'existing', relation: 'owner', propertyId: '', buildingId: '', microMarketId: options.markets[1]?.id ?? options.markets[0]?.id ?? '',
      propertyType: 'apartment', segment: 'residential', wing: '', unitNumber: '', floorNumber: '', bhk: '', carpetSqft: '', furnishing: '',
    });
  };

  return (
    <>
      <PageHeader
        title="Owners and landlords"
        description={`${visibleRows.length} owners and landlords, ${visibleRows.reduce((n, r) => n + r.activeMandates, 0)} active mandates.`}
        actions={canCreate ? <div className="flex gap-2"><ImportDialog entity="owners" onDone={() => router.refresh()} /><Button onClick={() => { setErrors({}); setOwnerDraft(newOwner()); }}><Plus aria-hidden /> Add owner</Button></div> : null}
      />
      <div className="px-4 pb-10 md:px-6">
        <DataTable
          module="owners"
          ariaLabel="Owners and landlords"
          rows={visibleRows}
          columns={columns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.fullName} ${r.primaryPhone ?? ''} ${r.primaryEmail ?? ''} ${r.city ?? ''}`}
          searchPlaceholder="Search by name, phone or email"
          filters={filters}
          onOpen={(r) => panel.open(r.id)}
          activeId={panel.panelId}
          exportName="owners"
          empty={<EmptyState title="No owners yet" description="Add the owners and landlords whose properties you represent. Mandates and listings hang off them." />}
        />
      </div>

      <DetailPanel
        open={!!current}
        onClose={panel.close}
        title={current?.fullName ?? ''}
        subtitle={current ? [showPhone(current.primaryPhone), current.primaryEmail].filter(Boolean).join(' · ') : undefined}
        badges={current ? <>{current.roles.filter((x) => x in ROLE_LABEL).map((x) => <Badge key={x} variant={x === 'landlord' ? 'info' : 'brand'}>{ROLE_LABEL[x]}</Badge>)}{current.isNri ? <Badge variant="accent">NRI</Badge> : null}</> : null}
        actions={current ? (
          <>
            {canEdit ? <Button size="sm" variant="secondary" onClick={() => { setErrors({}); setOwnerDraft(editOwner(current)); }}><Pencil aria-hidden /> Edit</Button> : null}
            {canDelete ? <Button size="sm" variant="ghost" onClick={() => archive(current)}><Archive aria-hidden /> Archive</Button> : null}
          </>
        ) : null}
        tab={panel.tab}
        onTabChange={panel.setTab}
        tabs={current ? [
          { id: 'overview', label: 'Overview', content: <OwnerOverview o={current} /> },
          { id: 'properties', label: 'Properties', count: current.propertiesCount, content: () => <OwnerProperties id={current.id} canEdit={canEdit} onAdd={() => openProperty(current.id)} onUnlink={(pid) => unlink(current.id, pid)} onMandate={(pid) => openMandate(current.id, pid)} /> },
          { id: 'listings', label: 'Listings', count: current.liveListings, content: () => <OwnerListings id={current.id} /> },
          { id: 'mandates', label: 'Mandates', count: current.activeMandates, content: () => <OwnerMandates id={current.id} canEdit={canEdit} onAdd={(pid) => openMandate(current.id, pid)} onEdit={(m) => openMandate(current.id, m.propertyId, m)} /> },
          { id: 'activity', label: 'Activity', content: <Placeholder title="Communication history">Calls, WhatsApp and email with this owner will show here once the inbox lands. Nothing is sent from development.</Placeholder> },
        ] : []}
      />

      <Sheet open={ownerDraft !== null} onOpenChange={(o) => !o && setOwnerDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{ownerDraft?.id ? `Edit ${ownerDraft.fullName}` : 'Add owner or landlord'}</SheetTitle>
            <SheetDescription>If this number is already in contacts, we add the role to that contact instead of creating a duplicate.</SheetDescription>
          </SheetHeader>
          {ownerDraft ? (
            <form onSubmit={saveOwner} className="flex flex-col gap-4 px-4 pb-6" noValidate>
              <Field id="o-name" label="Full name" error={errors.fullName}>
                <Input id="o-name" value={ownerDraft.fullName} onChange={(e) => setOwnerDraft({ ...ownerDraft, fullName: e.target.value })} aria-invalid={!!errors.fullName} autoFocus />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="o-phone" label="Mobile" error={errors.primaryPhone}>
                  <Input id="o-phone" type="tel" inputMode="tel" placeholder="98XXX XXXXX" value={ownerDraft.primaryPhone} onChange={(e) => setOwnerDraft({ ...ownerDraft, primaryPhone: e.target.value })} aria-invalid={!!errors.primaryPhone} />
                </Field>
                <Field id="o-email" label="Email (optional)" error={errors.primaryEmail}>
                  <Input id="o-email" type="email" value={ownerDraft.primaryEmail} onChange={(e) => setOwnerDraft({ ...ownerDraft, primaryEmail: e.target.value })} />
                </Field>
              </div>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-ui font-medium">Role</legend>
                <div className="flex gap-4">
                  {OWNER_ROLES.map((r) => (
                    <label key={r} className="flex items-center gap-2 text-ui">
                      <input type="checkbox" className="size-4" checked={ownerDraft.roles.includes(r)} onChange={(e) => setOwnerDraft({ ...ownerDraft, roles: e.target.checked ? [...ownerDraft.roles, r] : ownerDraft.roles.filter((x) => x !== r) })} />
                      {ROLE_LABEL[r]}
                    </label>
                  ))}
                </div>
                {errors.roles ? <p className="text-ui-sm text-danger-600">{errors.roles[0]}</p> : null}
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="o-lang" label="Preferred language">
                  <NativeSelect id="o-lang" value={ownerDraft.language} onChange={(e) => setOwnerDraft({ ...ownerDraft, language: e.target.value as OwnerDraft['language'] })}>
                    <option value="">Not set</option><option value="en">English</option><option value="hi">Hindi</option><option value="mr">Marathi</option>
                  </NativeSelect>
                </Field>
                <Field id="o-city" label="Lives in">
                  <Input id="o-city" value={ownerDraft.city} onChange={(e) => setOwnerDraft({ ...ownerDraft, city: e.target.value })} />
                </Field>
              </div>
              <Field id="o-agent" label="Relationship owner">
                <NativeSelect id="o-agent" value={ownerDraft.ownerUserId} onChange={(e) => setOwnerDraft({ ...ownerDraft, ownerUserId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {options.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </NativeSelect>
              </Field>
              <label className="flex items-center gap-2 text-ui">
                <input type="checkbox" className="size-4" checked={ownerDraft.isNri} onChange={(e) => setOwnerDraft({ ...ownerDraft, isNri: e.target.checked })} />
                NRI owner (lives outside India)
              </label>
              <Field id="o-notes" label="Notes" hint="Private to your team">
                <Textarea id="o-notes" rows={3} value={ownerDraft.notes} onChange={(e) => setOwnerDraft({ ...ownerDraft, notes: e.target.value })} />
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setOwnerDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Saving' : ownerDraft.id ? 'Save changes' : 'Add owner'}</Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      <Sheet open={mandateDraft !== null} onOpenChange={(o) => !o && setMandateDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{mandateDraft?.id ? 'Edit mandate' : 'Add mandate'}</SheetTitle>
            <SheetDescription>The owner&apos;s written permission to market the property, with dates and commission.</SheetDescription>
          </SheetHeader>
          {mandateDraft ? <MandateForm draft={mandateDraft} setDraft={setMandateDraft} errors={errors} pending={pending} onSubmit={saveMandate} /> : null}
        </SheetContent>
      </Sheet>

      <Sheet open={propDraft !== null} onOpenChange={(o) => !o && setPropDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Add property to owner</SheetTitle>
            <SheetDescription>Link a unit already on file, or describe a new one. Unit numbers stay internal.</SheetDescription>
          </SheetHeader>
          {propDraft ? <PropertyForm draft={propDraft} setDraft={setPropDraft} errors={errors} pending={pending} onSubmit={saveProperty} options={options} canCreateProperty={canCreateProperty} /> : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function OwnerOverview({ o }: { o: OwnerRow }) {
  const end = daysUntil(o.nextMandateEnd);
  return (
    <>
      <PanelSection title="Contact">
        <FactGrid
          items={[
            { label: 'Mobile', value: showPhone(o.primaryPhone) },
            { label: 'Email', value: o.primaryEmail },
            { label: 'Lives in', value: o.city },
            { label: 'Language', value: o.language ? ({ en: 'English', hi: 'Hindi', mr: 'Marathi' } as Record<string, string>)[o.language] ?? o.language : null },
            { label: 'NRI', value: o.isNri ? 'Yes' : 'No' },
            { label: 'Relationship owner', value: o.ownerUserName },
          ]}
        />
      </PanelSection>
      <PanelSection title="Portfolio">
        <FactGrid
          items={[
            { label: 'Properties', value: o.propertiesCount },
            { label: 'Live listings', value: o.liveListings },
            { label: 'Active mandates', value: o.activeMandates },
            { label: 'Next mandate ends', value: o.nextMandateEnd ? `${formatDate(o.nextMandateEnd)}${end !== null && end <= 30 ? ` (in ${Math.max(end, 0)} days)` : ''}` : 'None active' },
          ]}
        />
      </PanelSection>
      <PanelSection title="Owner portal">
        <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5 text-ui">
          <span>
            <span className="block font-medium">Portal access</span>
            <span className="block text-ui-sm text-fg-muted">Owners sign in at /portal with a one-time code sent to their phone to see enquiries, visits and offers on their listings. This turns on after their first sign-in.</span>
          </span>
          <input type="checkbox" className="size-4" checked={o.portalAccess} disabled readOnly />
        </label>
      </PanelSection>
      {o.notes ? (
        <PanelSection title="Notes">
          <p className="text-ui whitespace-pre-line text-fg-muted">{o.notes}</p>
        </PanelSection>
      ) : null}
    </>
  );
}

function useOwnerDetail(id: string) {
  return useQuery({ queryKey: ['owner-detail', id], queryFn: () => fetchOwnerDetail(id), staleTime: 30_000 });
}

function OwnerProperties({ id, canEdit, onAdd, onUnlink, onMandate }: { id: string; canEdit: boolean; onAdd: () => void; onUnlink: (propertyId: string) => void; onMandate: (propertyId: string) => void }) {
  const q = useOwnerDetail(id);
  if (q.isPending) return <PanelLoading />;
  const props = q.data?.properties ?? [];
  return (
    <PanelSection title="Properties" action={canEdit ? <Button size="sm" variant="secondary" onClick={onAdd}><Link2 aria-hidden /> Add property</Button> : null}>
      {props.length === 0 ? <p className="text-ui text-fg-muted">No properties linked yet.</p> : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {props.map((p) => (
            <li key={p.propertyId} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <a href={`/app/properties?panel=${p.propertyId}`} className="flex min-w-0 items-center gap-2.5 hover:underline">
                <Home className="size-4 shrink-0 text-fg-muted" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate text-ui font-medium">{p.bhk ? `${p.bhk} BHK` : PROPERTY_TYPE_LABELS[p.propertyType as keyof typeof PROPERTY_TYPE_LABELS] ?? p.propertyType}, {p.buildingName ?? p.marketName}</span>
                  <span className="block text-caption text-fg-muted">
                    {[p.wing ? `Wing ${p.wing}` : null, p.unitNumber ? `Unit ${p.unitNumber}` : null, p.floorNumber !== null ? `Floor ${p.floorNumber}` : null, p.carpetSqft ? `${p.carpetSqft} sq ft carpet` : null].filter(Boolean).join(', ')}
                  </span>
                </span>
              </a>
              <span className="flex shrink-0 items-center gap-1">
                <Badge variant={p.isPrimary ? 'brand' : 'neutral'}>{RELATION_LABELS[p.relation as keyof typeof RELATION_LABELS] ?? p.relation}</Badge>
                {canEdit ? (
                  <>
                    <Button size="icon" variant="ghost" aria-label="Add mandate for this property" title="Add mandate" onClick={() => onMandate(p.propertyId)}><FileSignature aria-hidden /></Button>
                    <Button size="icon" variant="ghost" aria-label="Unlink property" title="Unlink" onClick={() => onUnlink(p.propertyId)}><Unlink aria-hidden /></Button>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </PanelSection>
  );
}

function OwnerListings({ id }: { id: string }) {
  const q = useOwnerDetail(id);
  if (q.isPending) return <PanelLoading />;
  return <ListingMiniList items={q.data?.listings ?? []} empty="No listings for this owner's properties yet." />;
}

function OwnerMandates({ id, canEdit, onAdd, onEdit }: { id: string; canEdit: boolean; onAdd: (propertyId: string) => void; onEdit: (m: OwnerMandate) => void }) {
  const q = useOwnerDetail(id);
  if (q.isPending) return <PanelLoading />;
  const ms = q.data?.mandates ?? [];
  const firstProperty = q.data?.properties[0]?.propertyId;
  return (
    <PanelSection
      title="Mandates"
      action={canEdit ? (
        <Button size="sm" variant="secondary" disabled={!firstProperty} title={firstProperty ? undefined : 'Link a property first'} onClick={() => firstProperty && onAdd(firstProperty)}><Plus aria-hidden /> Add mandate</Button>
      ) : null}
    >
      {!firstProperty ? <p className="mb-2 text-ui-sm text-fg-muted">Link a property to this owner before adding a mandate.</p> : null}
      {ms.length === 0 ? <p className="text-ui text-fg-muted">No mandates on file.</p> : (
        <ul className="flex flex-col gap-2" data-testid="mandate-list">
          {ms.map((m) => {
            const d = daysUntil(m.endDate);
            return (
              <li key={m.id} className="rounded-md border border-border px-3 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-ui font-medium">{m.propertyLabel}</p>
                    <p className="text-ui-sm text-fg-muted">
                      {MANDATE_KIND_LABELS[m.kind]}, {m.startDate ? formatDate(m.startDate) : 'no start'} to {m.endDate ? formatDate(m.endDate) : 'no end'}
                      {m.status === 'active' && d !== null && d <= 30 ? <span className="ml-1 font-medium text-warning-700 dark:text-warning-300">({d < 0 ? 'overdue' : `${d} days left`})</span> : null}
                    </p>
                    <p className="text-ui-sm">Commission: {commissionLabel(m)}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1">
                    <Badge variant={m.status === 'active' ? 'success' : m.status === 'draft' ? 'neutral' : 'warning'}>{MANDATE_STATUS_LABELS[m.status]}</Badge>
                    {canEdit ? <Button size="icon" variant="ghost" aria-label="Edit mandate" onClick={() => onEdit(m)}><Pencil aria-hidden /></Button> : null}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </PanelSection>
  );
}

function MandateForm({
  draft, setDraft, errors, pending, onSubmit,
}: { draft: MandateDraft; setDraft: (d: MandateDraft | null) => void; errors: FieldErrors; pending: boolean; onSubmit: (e: React.FormEvent) => void }) {
  const q = useOwnerDetail(draft.ownerContactId);
  const props = q.data?.properties ?? [];
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 pb-6" noValidate>
      <Field id="m-prop" label="Property" error={errors.propertyId}>
        <NativeSelect id="m-prop" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {props.map((p) => (
            <option key={p.propertyId} value={p.propertyId}>
              {[p.bhk ? `${p.bhk} BHK` : p.propertyType.replace(/_/g, ' '), p.buildingName ?? p.marketName, p.wing ? `Wing ${p.wing}` : null, p.floorNumber !== null ? `Floor ${p.floorNumber}` : null].filter(Boolean).join(', ')}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="m-kind" label="Type">
          <NativeSelect id="m-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as MandateDraft['kind'] })}>
            {MANDATE_KINDS.map((k) => <option key={k} value={k}>{MANDATE_KIND_LABELS[k]}</option>)}
          </NativeSelect>
        </Field>
        <Field id="m-status" label="Status">
          <NativeSelect id="m-status" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as MandateDraft['status'] })}>
            {MANDATE_STATUSES.map((s) => <option key={s} value={s}>{MANDATE_STATUS_LABELS[s]}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="m-start" label="Starts" error={errors.startDate}>
          <Input id="m-start" type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />
        </Field>
        <Field id="m-end" label="Ends" error={errors.endDate}>
          <Input id="m-end" type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} aria-invalid={!!errors.endDate} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="m-pct" label="Commission % (sale)" hint="Usually 1 to 2" error={errors.commissionPercent}>
          <Input id="m-pct" inputMode="decimal" value={draft.commissionPercent} onChange={(e) => setDraft({ ...draft, commissionPercent: e.target.value })} />
        </Field>
        <Field id="m-months" label="Months of rent (rental)" hint="Usually 1" error={errors.commissionMonths}>
          <Input id="m-months" inputMode="decimal" value={draft.commissionMonths} onChange={(e) => setDraft({ ...draft, commissionMonths: e.target.value })} />
        </Field>
      </div>
      <Field id="m-terms" label="Other terms" error={errors.commissionTerms}>
        <Textarea id="m-terms" rows={3} value={draft.commissionTerms} onChange={(e) => setDraft({ ...draft, commissionTerms: e.target.value })} aria-invalid={!!errors.commissionTerms} />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Saving' : draft.id ? 'Save mandate' : 'Add mandate'}</Button>
      </div>
    </form>
  );
}

function PropertyForm({
  draft, setDraft, errors, pending, onSubmit, options, canCreateProperty,
}: {
  draft: PropertyDraft;
  setDraft: (d: PropertyDraft | null) => void;
  errors: FieldErrors;
  pending: boolean;
  onSubmit: (e: React.FormEvent) => void;
  options: PmsOptions;
  canCreateProperty: boolean;
}) {
  const picks = useQuery({ queryKey: ['property-picks'], queryFn: () => fetchPropertyPickList(), staleTime: 60_000, enabled: draft.mode === 'existing' });
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 pb-6" noValidate>
      <div className="inline-flex self-start rounded-sm border border-border p-0.5" role="group" aria-label="Property source">
        {(['existing', 'new'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={draft.mode === m}
            disabled={m === 'new' && !canCreateProperty}
            onClick={() => setDraft({ ...draft, mode: m })}
            className="inline-flex h-8 items-center rounded-xs px-3 text-ui-sm text-fg-muted aria-pressed:bg-brand-50 aria-pressed:text-brand-700 disabled:opacity-50 max-md:h-10 dark:aria-pressed:bg-surface-raised dark:aria-pressed:text-fg"
          >
            {m === 'existing' ? 'Existing property' : 'New property'}
          </button>
        ))}
      </div>
      <Field id="p-rel" label="Relation to property">
        <NativeSelect id="p-rel" value={draft.relation} onChange={(e) => setDraft({ ...draft, relation: e.target.value as PropertyDraft['relation'] })}>
          {OWNER_RELATIONS.map((r) => <option key={r} value={r}>{RELATION_LABELS[r]}</option>)}
        </NativeSelect>
      </Field>
      {draft.mode === 'existing' ? (
        <Field id="p-pick" label="Property" error={errors.propertyId}>
          <NativeSelect id="p-pick" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })} disabled={picks.isPending}>
            <option value="">{picks.isPending ? 'Loading properties' : 'Pick a property'}</option>
            {(picks.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </NativeSelect>
        </Field>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="p-market" label="Micro-market" error={errors.microMarketId}>
              <NativeSelect id="p-market" value={draft.microMarketId} onChange={(e) => setDraft({ ...draft, microMarketId: e.target.value })}>
                {options.markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </NativeSelect>
            </Field>
            <Field id="p-type" label="Type">
              <NativeSelect id="p-type" value={draft.propertyType} onChange={(e) => {
                const t = e.target.value as PropertyDraft['propertyType'];
                setDraft({ ...draft, propertyType: t, segment: ['office', 'shop', 'showroom', 'warehouse'].includes(t) ? 'commercial' : 'residential' });
              }}>
                {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{PROPERTY_TYPE_LABELS[t]}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="p-wing" label="Wing"><Input id="p-wing" value={draft.wing} onChange={(e) => setDraft({ ...draft, wing: e.target.value })} /></Field>
            <Field id="p-unit" label="Unit no." hint="Internal only"><Input id="p-unit" value={draft.unitNumber} onChange={(e) => setDraft({ ...draft, unitNumber: e.target.value })} /></Field>
            <Field id="p-floor" label="Floor" error={errors.floorNumber}><Input id="p-floor" inputMode="numeric" value={draft.floorNumber} onChange={(e) => setDraft({ ...draft, floorNumber: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="p-bhk" label="BHK" error={errors.bhk}><Input id="p-bhk" inputMode="decimal" value={draft.bhk} onChange={(e) => setDraft({ ...draft, bhk: e.target.value })} /></Field>
            <Field id="p-carpet" label="Carpet sq ft" error={errors.carpetSqft}><Input id="p-carpet" inputMode="numeric" value={draft.carpetSqft} onChange={(e) => setDraft({ ...draft, carpetSqft: e.target.value })} /></Field>
            <Field id="p-furn" label="Furnishing">
              <NativeSelect id="p-furn" value={draft.furnishing} onChange={(e) => setDraft({ ...draft, furnishing: e.target.value as PropertyDraft['furnishing'] })}>
                <option value="">Not set</option>
                {FURNISHINGS.map((f) => <option key={f} value={f}>{FURNISHING_LABELS[f]}</option>)}
              </NativeSelect>
            </Field>
          </div>
        </>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending ? 'Saving' : draft.mode === 'new' ? 'Add property' : 'Link property'}</Button>
      </div>
    </form>
  );
}
