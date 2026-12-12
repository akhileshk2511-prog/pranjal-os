'use client';
// Maintenance requests: raise, assign to a person and a vendor, quote, get the owner's go-ahead, fix, bill, close.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Field, fieldCls, PhotoButton, PropertyPicker, uploadPhotos, type PropertyChoice } from '@/modules/inspections/components/bits';
import { ContactSearch } from '@/modules/keys/components/keys-board';
import { createRequest, fetchRequest, moveRequest, recordOwnerApproval, updateRequest } from '../actions';
import {
  BORNE_LABEL, CATEGORIES, CATEGORY_LABEL, needsOwnerApproval, nextStatuses, PRIORITY_LABEL, STATUS_LABEL,
  type Category, type CostBorneBy, type MaintenanceStatus, type Priority,
} from '../service';
import type { MaintenanceDetail, MaintenanceRow } from '../types';

const statusTone: Record<MaintenanceStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand'> = {
  open: 'info', acknowledged: 'brand', awaiting_owner_approval: 'warning', in_progress: 'info', resolved: 'success', closed: 'neutral', rejected: 'neutral',
};
const prioTone: Record<Priority, 'neutral' | 'warning' | 'danger'> = { low: 'neutral', normal: 'neutral', high: 'warning', urgent: 'danger' };

const toPaise = (s: string): number | null => {
  const t = s.replace(/[^\d.]/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const toRupees = (p: number | null) => (p === null ? '' : String(Math.round(p / 100)));

export function MaintenanceBoard({
  rows, agents, properties, canCreate, canEdit, initialId,
}: {
  rows: MaintenanceRow[]; agents: { id: string; name: string }[]; properties: PropertyChoice[]; canCreate: boolean; canEdit: boolean; initialId?: string;
}) {
  const router = useRouter();
  const [openId, setOpenId] = React.useState<string | null>(initialId ?? null);
  const [adding, setAdding] = React.useState(false);
  return (
    <>
      {canCreate ? (
        <div className="flex justify-end">
          <Button onClick={() => setAdding(true)} data-testid="new-request">
            New request
          </Button>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">Nothing here. Good.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="request-list">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-neutral-50" data-testid="request-row">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-fg">{r.title}</span>
                    <Badge variant={statusTone[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    {r.priority !== 'normal' ? <Badge variant={prioTone[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge> : null}
                    {r.breached ? <Badge variant="danger">Past response time</Badge> : null}
                  </div>
                  <div className="truncate text-ui-sm text-fg-muted">
                    {r.ref}, {CATEGORY_LABEL[r.category]}, {r.property}
                  </div>
                </div>
                <div className="text-right text-ui-sm text-fg-muted">
                  <div>{r.assignee ?? 'Unassigned'}{r.vendor ? `, ${r.vendor}` : ''}</div>
                  <div className="tnum">
                    {r.actualCostPaise !== null ? `Bill ${formatINR(r.actualCostPaise)}` : r.estimatePaise !== null ? `Estimate ${formatINR(r.estimatePaise)}` : formatDate(r.createdAt)}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      <RequestSheet
        key={openId ?? 'none'}
        id={openId}
        agents={agents}
        canEdit={canEdit}
        onClose={() => setOpenId(null)}
        onChanged={() => router.refresh()}
      />
      {adding ? (
        <NewRequestDialog
          properties={properties}
          onClose={() => setAdding(false)}
          onDone={(id) => {
            setAdding(false);
            setOpenId(id);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function NewRequestDialog({ properties, onClose, onDone }: { properties: PropertyChoice[]; onClose: () => void; onDone: (id: string) => void }) {
  const [propertyId, setPropertyId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [category, setCategory] = React.useState<Category>('plumbing');
  const [priority, setPriority] = React.useState<Priority>('normal');
  const [tenant, setTenant] = React.useState(true);
  const [landlord, setLandlord] = React.useState(true);
  const [pending, start] = React.useTransition();
  const prop = properties.find((p) => p.id === propertyId);
  const submit = () =>
    start(async () => {
      if (!propertyId) {
        toast.error('Pick a property');
        return;
      }
      const res = await createRequest({ propertyId, leaseId: prop?.leaseId ?? null, title, description: description || undefined, category, priority, visibleToTenant: tenant, visibleToLandlord: landlord });
      if (!res.ok) toast.error(res.fieldErrors?.title?.[0] ?? res.error);
      else {
        toast.success(`${res.data.ref} raised`);
        onDone(res.data.id);
      }
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New maintenance request</DialogTitle>
          <DialogDescription>It is assigned to you; reassign it from the request.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Property" htmlFor="mr-property">
            <PropertyPicker id="mr-property" options={properties} value={propertyId} onChange={setPropertyId} />
          </Field>
          <Field label="What needs fixing" htmlFor="mr-title">
            <input id="mr-title" className={fieldCls} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="Kitchen tap leaking" data-testid="mr-title" />
          </Field>
          <Field label="Details (optional)" htmlFor="mr-desc">
            <textarea id="mr-desc" className={cn(fieldCls, 'h-20 py-2')} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="mr-cat">
              <select id="mr-cat" className={fieldCls} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Priority" htmlFor="mr-prio">
              <select id="mr-prio" className={fieldCls} value={priority} onChange={(e) => setPriority(e.target.value as Priority)} data-testid="mr-priority">
                {(['low', 'normal', 'high', 'urgent'] as const).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Visibility tenant={tenant} landlord={landlord} onTenant={setTenant} onLandlord={setLandlord} />
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending} data-testid="mr-save">
            Raise request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Visibility({ tenant, landlord, onTenant, onLandlord, disabled }: { tenant: boolean; landlord: boolean; onTenant: (v: boolean) => void; onLandlord: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-border p-3">
      <span className="text-ui-sm font-medium">Show in portals</span>
      <label className="flex items-center justify-between gap-2 text-ui">
        Tenant can see this request
        <Switch checked={tenant} onCheckedChange={onTenant} disabled={disabled} data-testid="vis-tenant" />
      </label>
      <label className="flex items-center justify-between gap-2 text-ui">
        Landlord can see this request
        <Switch checked={landlord} onCheckedChange={onLandlord} disabled={disabled} data-testid="vis-landlord" />
      </label>
    </div>
  );
}

function RequestSheet({ id, agents, canEdit, onClose, onChanged }: { id: string | null; agents: { id: string; name: string }[]; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const [r, setR] = React.useState<MaintenanceDetail | null>(null);
  const [pending, start] = React.useTransition();
  const [estimate, setEstimate] = React.useState('');
  const [bill, setBill] = React.useState('');
  const apply = React.useCallback((d: MaintenanceDetail | null) => {
    setR(d);
    setEstimate(toRupees(d?.estimatePaise ?? null));
    setBill(toRupees(d?.actualCostPaise ?? null));
  }, []);
  const load = React.useCallback(async (rid: string) => apply(await fetchRequest(rid)), [apply]);
  React.useEffect(() => {
    if (!id) return;
    let live = true;
    void fetchRequest(id).then((d) => {
      if (live) apply(d);
    });
    return () => {
      live = false;
    };
  }, [id, apply]);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (ok) toast.success(ok);
      if (id) await load(id);
      onChanged();
    });
  const update = (patch: Omit<Parameters<typeof updateRequest>[0], 'id'>, ok?: string) => id && run(() => updateRequest({ id, ...patch }), ok);

  const editable = canEdit && !!r && r.status !== 'closed';
  const approval = r ? needsOwnerApproval(r.estimatePaise, r.ownerApprovedAt) : false;

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg" data-testid="request-sheet">
        <SheetHeader>
          <SheetTitle>{r ? r.title : 'Loading'}</SheetTitle>
          <SheetDescription>{r ? `${r.ref}, ${r.property}${r.leaseCode ? `, lease ${r.leaseCode}` : ''}` : ' '}</SheetDescription>
        </SheetHeader>
        {r ? (
          <div className="flex flex-col gap-5 px-4 pb-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusTone[r.status]} data-testid="request-status">{STATUS_LABEL[r.status]}</Badge>
              <Badge variant={prioTone[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge>
              <span className="text-ui-sm text-fg-muted">{CATEGORY_LABEL[r.category]}{r.raisedBy ? `, raised by ${r.raisedBy}` : ''}</span>
            </div>
            {r.description ? <p className="whitespace-pre-line text-ui text-fg">{r.description}</p> : null}

            {editable && nextStatuses(r.status).length ? (
              <div className="flex flex-wrap gap-2">
                {approval && r.status !== 'awaiting_owner_approval' && nextStatuses(r.status).includes('awaiting_owner_approval') ? (
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => moveRequest({ id: r.id, to: 'awaiting_owner_approval' }), 'Sent for the owner’s approval')}>
                    Ask owner to approve
                  </Button>
                ) : null}
                {approval ? (
                  <Button size="sm" disabled={pending} onClick={() => run(() => recordOwnerApproval({ id: r.id }), 'Owner approval recorded')} data-testid="owner-approved">
                    Owner approved
                  </Button>
                ) : null}
                {nextStatuses(r.status)
                  .filter((s) => s !== 'awaiting_owner_approval')
                  .map((s) => (
                    <Button key={s} size="sm" variant={s === 'rejected' ? 'ghost' : 'secondary'} disabled={pending} onClick={() => run(() => moveRequest({ id: r.id, to: s }), STATUS_LABEL[s])} data-testid={`to-${s}`}>
                      {s === 'in_progress' ? 'Start work' : s === 'resolved' ? 'Mark fixed' : s === 'closed' ? 'Close' : s === 'rejected' ? 'Reject' : s === 'open' ? 'Reopen' : STATUS_LABEL[s]}
                    </Button>
                  ))}
              </div>
            ) : null}
            {approval ? <p className="text-ui-sm text-warning-text">The estimate is above ₹5,000, so work starts only after the owner approves.</p> : null}
            {r.ownerApprovedAt ? <p className="text-ui-sm text-success-text">Owner approved on {formatDate(r.ownerApprovedAt)}</p> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Assigned to" htmlFor="mr-assignee">
                <select id="mr-assignee" className={fieldCls} disabled={!editable || pending} value={r.assignedUserId ?? ''} onChange={(e) => update({ assignedUserId: e.target.value || null }, 'Assigned')}>
                  <option value="">Unassigned</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Vendor">
                {editable ? (
                  <ContactSearch role="vendor" value={r.vendorContactId ? { id: r.vendorContactId, name: r.vendor ?? 'Vendor' } : null} onPick={(c) => update({ vendorContactId: c?.id ?? null }, c ? 'Vendor set' : undefined)} />
                ) : (
                  <span className="text-ui">{r.vendor ?? 'None'}</span>
                )}
              </Field>
              <Field label="Estimate ₹" htmlFor="mr-estimate">
                <input
                  id="mr-estimate"
                  inputMode="numeric"
                  className={fieldCls}
                  disabled={!editable}
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                  onBlur={() => toPaise(estimate) !== r.estimatePaise && update({ estimatePaise: toPaise(estimate) }, 'Estimate saved')}
                  data-testid="mr-estimate"
                />
              </Field>
              <Field label="Final bill ₹" htmlFor="mr-bill">
                <input
                  id="mr-bill"
                  inputMode="numeric"
                  className={fieldCls}
                  disabled={!editable}
                  value={bill}
                  onChange={(e) => setBill(e.target.value)}
                  onBlur={() => toPaise(bill) !== r.actualCostPaise && update({ actualCostPaise: toPaise(bill) }, 'Bill saved')}
                  data-testid="mr-bill"
                />
              </Field>
              <Field label="Paid by" htmlFor="mr-borne">
                <select id="mr-borne" className={fieldCls} disabled={!editable || pending} value={r.costBorneBy ?? ''} onChange={(e) => update({ costBorneBy: (e.target.value || null) as CostBorneBy | null })}>
                  <option value="">Not decided</option>
                  {(['owner', 'tenant', 'agency'] as const).map((b) => (
                    <option key={b} value={b}>
                      {BORNE_LABEL[b]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Priority" htmlFor="mr-prio-edit">
                <select id="mr-prio-edit" className={fieldCls} disabled={!editable || pending} value={r.priority} onChange={(e) => update({ priority: e.target.value as Priority })}>
                  {(['low', 'normal', 'high', 'urgent'] as const).map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Visibility
              tenant={r.visibleToTenant}
              landlord={r.visibleToLandlord}
              disabled={!editable || pending}
              onTenant={(v) => update({ visibleToTenant: v })}
              onLandlord={(v) => update({ visibleToLandlord: v })}
            />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-ui-sm font-medium">Photos</span>
                {editable ? (
                  <PhotoButton
                    label="Add photos"
                    disabled={pending}
                    onFiles={(files) =>
                      start(async () => {
                        const res = await uploadPhotos({ target: 'maintenance', requestId: r.id }, files);
                        if (!res.ok) toast.error(res.error);
                        else await load(r.id);
                      })
                    }
                  />
                ) : null}
              </div>
              {r.photos.length ? (
                <div className="flex flex-wrap gap-2">
                  {r.photos.map((p) => (
                    <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
                      <img src={p.url} alt="Maintenance photo" className="size-20 rounded-sm border border-border object-cover" loading="lazy" />
                    </a>
                  ))}
                </div>
              ) : (
                <span className="text-ui-sm text-fg-muted">No photos yet</span>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-ui-sm font-medium">History</span>
              <ol className="flex flex-col gap-2" data-testid="request-history">
                {r.history.map((h, i) => (
                  <li key={i} className="border-l-2 border-border pl-3 text-ui-sm">
                    <div className="text-fg">{h.summary}</div>
                    <div className="text-fg-muted">
                      {formatDate(h.at)}, {formatTime(h.at)}
                      {h.by ? `, ${h.by}` : ''}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
