'use client';
// Key register: who holds which key, check out and in, hand over, history. Overdue keys sit at the top in red.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Field, fieldCls, PropertyPicker, type PropertyChoice } from '@/modules/inspections/components/bits';
import { createKey, fetchKeyHistory, findContacts, moveKey } from '../actions';
import { ACTION_LABEL, dueLabel, HOLDER_LABEL, STATUS_LABEL, type HolderType, type KeyStatus } from '../service';
import type { KeyMovementRow, KeyRow } from '../types';

const statusTone: Record<KeyStatus, 'neutral' | 'info' | 'success' | 'warning' | 'danger'> = {
  in_office: 'success', checked_out: 'info', with_owner: 'neutral', with_tenant: 'neutral', lost: 'danger',
};

function useNow(ms = 30_000) {
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => {
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [ms]);
  return now;
}

export function KeysBoard({
  rows, agents, me, canEdit, canCreate, properties,
}: {
  rows: KeyRow[]; agents: { id: string; name: string }[]; me: string; canEdit: boolean; canCreate: boolean; properties: PropertyChoice[];
}) {
  const router = useRouter();
  const now = useNow();
  const [moving, setMoving] = React.useState<{ k: KeyRow; handover: boolean } | null>(null);
  const [history, setHistory] = React.useState<KeyRow | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [pending, start] = React.useTransition();

  const checkIn = (k: KeyRow) =>
    start(async () => {
      const res = await moveKey({ keyId: k.id, action: 'check_in' });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${k.tagNumber ?? 'Key'} is back in the office`);
        router.refresh();
      }
    });

  return (
    <>
      {canCreate ? (
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setAdding(true)} data-testid="add-key">
            Add key
          </Button>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">No keys match.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="key-list">
          {rows.map((k) => {
            const overdue = now ? k.status === 'checked_out' && !!k.dueBackAt && new Date(k.dueBackAt) < now : k.overdue;
            return (
              <li key={k.id} className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3', overdue && 'bg-danger/5')} data-testid="key-row" data-tag={k.tagNumber ?? ''}>
                <div className="w-20 shrink-0 font-mono text-ui font-semibold text-fg">{k.tagNumber ?? '-'}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-ui text-fg">{k.property}</div>
                  <div className="truncate text-ui-sm text-fg-muted">
                    {k.label}
                    {k.copies > 1 ? `, ${k.copies} copies` : ''}
                    {k.location ? `, slot ${k.location}` : ''}
                  </div>
                </div>
                <div className="flex min-w-48 flex-col items-start gap-0.5 text-ui-sm">
                  <Badge variant={overdue ? 'danger' : statusTone[k.status]} data-testid="key-status">
                    {overdue ? 'Overdue' : STATUS_LABEL[k.status]}
                  </Badge>
                  {k.holder ? (
                    <span className="text-fg">
                      {k.holder} <span className="text-fg-muted">({HOLDER_LABEL[k.holderType].toLowerCase()})</span>
                    </span>
                  ) : null}
                  {k.dueBackAt && now ? <span className={cn('text-caption', overdue ? 'text-danger-text' : 'text-fg-muted')}>{dueLabel(k.dueBackAt, now)}</span> : null}
                </div>
                <div className="flex gap-2">
                  {canEdit && k.status === 'in_office' ? (
                    <Button size="sm" onClick={() => setMoving({ k, handover: false })} data-testid="key-checkout">
                      Check out
                    </Button>
                  ) : null}
                  {canEdit && k.status !== 'in_office' ? (
                    <Button size="sm" variant="secondary" disabled={pending} onClick={() => checkIn(k)} data-testid="key-checkin">
                      Check in
                    </Button>
                  ) : null}
                  {canEdit && k.status === 'in_office' ? (
                    <Button size="sm" variant="ghost" onClick={() => setMoving({ k, handover: true })}>
                      Hand over
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" onClick={() => setHistory(k)} data-testid="key-history">
                    History
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {moving ? (
        <MoveDialog
          k={moving.k}
          handover={moving.handover}
          agents={agents}
          me={me}
          onClose={() => setMoving(null)}
          onDone={() => {
            setMoving(null);
            router.refresh();
          }}
        />
      ) : null}
      <HistorySheet key={history?.id ?? 'none'} k={history} onClose={() => setHistory(null)} />
      {adding ? (
        <AddKeyDialog
          properties={properties}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function ContactSearch({ role, value, onPick }: { role?: 'vendor' | 'tenant' | 'owner'; value: { id: string; name: string } | null; onPick: (c: { id: string; name: string } | null) => void }) {
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<{ id: string; name: string; sub: string | null }[]>([]);
  React.useEffect(() => {
    let live = true;
    const t = window.setTimeout(async () => {
      const r = await findContacts(q, role === 'owner' ? undefined : role);
      if (live) setHits(r);
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q, role]);
  if (value)
    return (
      <div className="flex items-center justify-between rounded-sm border border-border px-3 py-2 text-ui">
        {value.name}
        <button type="button" className="text-ui-sm text-primary" onClick={() => onPick(null)}>
          Change
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-1">
      <input className={fieldCls} placeholder="Search name, company or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" data-testid="contact-search" />
      <ul className="max-h-40 overflow-y-auto rounded-sm border border-border">
        {hits.map((h) => (
          <li key={h.id}>
            <button type="button" className="flex w-full justify-between gap-2 px-3 py-1.5 text-left text-ui hover:bg-neutral-50" onClick={() => onPick({ id: h.id, name: h.name })}>
              <span>{h.name}</span>
              <span className="truncate text-ui-sm text-fg-muted">{h.sub}</span>
            </button>
          </li>
        ))}
        {!hits.length ? <li className="px-3 py-1.5 text-ui-sm text-fg-muted">No matches</li> : null}
      </ul>
    </div>
  );
}
export { ContactSearch };

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function MoveDialog({ k, handover, agents, me, onClose, onDone }: { k: KeyRow; handover: boolean; agents: { id: string; name: string }[]; me: string; onClose: () => void; onDone: () => void }) {
  const [holder, setHolder] = React.useState<HolderType>(handover ? 'tenant' : 'agent');
  const [userId, setUserId] = React.useState(me);
  const [contact, setContact] = React.useState<{ id: string; name: string } | null>(null);
  const [due, setDue] = React.useState(() => toLocalInput(new Date(Date.now() + 4 * 3_600_000)));
  const [purpose, setPurpose] = React.useState('');
  const [pending, start] = React.useTransition();
  const keeps = holder === 'owner' || holder === 'tenant';
  const submit = () =>
    start(async () => {
      const res = await moveKey({
        keyId: k.id,
        action: handover ? 'handover' : 'check_out',
        toHolderType: holder as 'agent' | 'owner' | 'tenant' | 'vendor' | 'other',
        toUserId: holder === 'agent' ? userId : null,
        toContactId: holder === 'agent' ? null : (contact?.id ?? null),
        dueBackAt: keeps || !due ? null : new Date(due).toISOString(),
        purpose: purpose || undefined,
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${k.tagNumber ?? 'Key'} ${handover ? 'handed over' : 'checked out'}`);
        onDone();
      }
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {handover ? 'Hand over' : 'Check out'} {k.tagNumber}
          </DialogTitle>
          <DialogDescription>{k.property}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-ui-sm font-medium">Who is taking it</legend>
            {(handover ? (['tenant', 'owner'] as const) : (['agent', 'vendor', 'other'] as const)).map((h) => (
              <label key={h} className="flex items-center gap-1.5 rounded-sm border border-border px-3 py-1.5 text-ui has-checked:border-primary has-checked:bg-brand-50">
                <input type="radio" name="holder" checked={holder === h} onChange={() => { setHolder(h); setContact(null); }} />
                {HOLDER_LABEL[h]}
              </label>
            ))}
          </fieldset>
          {holder === 'agent' ? (
            <Field label="Agent" htmlFor="key-agent">
              <select id="key-agent" className={fieldCls} value={userId} onChange={(e) => setUserId(e.target.value)} data-testid="key-agent">
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label={HOLDER_LABEL[holder]}>
              <ContactSearch role={holder === 'vendor' ? 'vendor' : holder === 'tenant' ? 'tenant' : holder === 'owner' ? 'owner' : undefined} value={contact} onPick={setContact} />
            </Field>
          )}
          {!keeps ? (
            <Field label="Due back" htmlFor="key-due" hint="You and the holder get an alert if it is not back by then.">
              <input id="key-due" type="datetime-local" className={fieldCls} value={due} onChange={(e) => setDue(e.target.value)} data-testid="key-due" />
            </Field>
          ) : null}
          <Field label="Purpose (optional)" htmlFor="key-purpose">
            <input id="key-purpose" className={fieldCls} maxLength={200} placeholder="Site visit, plumber, move-in" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending} data-testid="key-confirm">
            {handover ? 'Hand over' : 'Check out'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistorySheet({ k, onClose }: { k: KeyRow | null; onClose: () => void }) {
  const [rows, setRows] = React.useState<KeyMovementRow[] | null>(null);
  React.useEffect(() => {
    if (!k) return;
    let live = true;
    void fetchKeyHistory(k.id).then((r) => live && setRows(r));
    return () => {
      live = false;
    };
  }, [k]);
  return (
    <Sheet open={!!k} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Key {k?.tagNumber}</SheetTitle>
          <SheetDescription>{k?.property}</SheetDescription>
        </SheetHeader>
        <ol className="flex flex-col gap-3 overflow-y-auto px-4 pb-6" data-testid="key-history-list">
          {rows === null ? <li className="text-ui-sm text-fg-muted">Loading</li> : null}
          {rows?.map((m) => (
            <li key={m.id} className="border-l-2 border-border pl-3">
              <div className="text-ui text-fg">
                {ACTION_LABEL[m.action]}
                {m.to ? ` to ${m.to}` : ''}
              </div>
              <div className="text-ui-sm text-fg-muted">
                {formatDate(m.occurredAt)}, {formatTime(m.occurredAt)}
                {m.by ? `, by ${m.by}` : ''}
                {m.purpose ? `. ${m.purpose}` : ''}
              </div>
              {m.dueBackAt ? <div className="text-caption text-fg-muted">Due back {formatDate(m.dueBackAt)}, {formatTime(m.dueBackAt)}</div> : null}
            </li>
          ))}
        </ol>
      </SheetContent>
    </Sheet>
  );
}

function AddKeyDialog({ properties, onClose, onDone }: { properties: PropertyChoice[]; onClose: () => void; onDone: () => void }) {
  const [propertyId, setPropertyId] = React.useState('');
  const [label, setLabel] = React.useState('Main door and bedroom keys');
  const [tag, setTag] = React.useState('');
  const [copies, setCopies] = React.useState(1);
  const [location, setLocation] = React.useState('');
  const [pending, start] = React.useTransition();
  const submit = () =>
    start(async () => {
      if (!propertyId) {
        toast.error('Pick a property');
        return;
      }
      const res = await createKey({ propertyId, label, tagNumber: tag || undefined, copies, location: location || undefined });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`Key ${res.data.tagNumber} added`);
        onDone();
      }
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a key set</DialogTitle>
          <DialogDescription>Leave the tag blank to get the next K number.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Property" htmlFor="key-property">
            <PropertyPicker id="key-property" options={properties} value={propertyId} onChange={setPropertyId} />
          </Field>
          <Field label="What is on the ring" htmlFor="key-label">
            <input id="key-label" className={fieldCls} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tag" htmlFor="key-tag">
              <input id="key-tag" className={fieldCls} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="K-101" maxLength={20} />
            </Field>
            <Field label="Copies" htmlFor="key-copies">
              <input id="key-copies" type="number" min={1} max={20} className={fieldCls} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="Cabinet slot" htmlFor="key-slot">
              <input id="key-slot" className={fieldCls} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="A-12" maxLength={60} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending} data-testid="key-save">
            Add key
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
