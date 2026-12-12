'use client';
// Deal record: stage, key numbers, offers ladder with one-tap answers, and the document checklist.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatDate, formatINR, formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { moveDealStage, offerAction, updateChecklist, updateDealFields } from '../actions';
import {
  checklistProgress, DEAL_TYPE_LABEL, isRentDeal, OFFER_BY_LABEL, offerGap, openOffer, parseRupees, partiesFor, type ChecklistItem, type OfferBy,
} from '../service';
import type { DealDetail, OfferDTO } from '../types';

type Result = { ok: true } | { ok: false; error: string };

export function DealView({ deal }: { deal: DealDetail }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [checklist, setChecklist] = React.useState(deal.checklist);
  const [seen, setSeen] = React.useState(deal.checklist);
  if (seen !== deal.checklist) {
    setSeen(deal.checklist);
    setChecklist(deal.checklist);
  }
  const rent = isRentDeal(deal.dealType);
  const money = (p: number | null) => (p ? `${formatINR(p)}${rent ? ' a month' : ''}` : 'Not set');
  const editable = deal.canEdit && deal.status === 'open';

  const run = async (fn: () => Promise<Result>, ok: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    toast.success(ok);
    router.refresh();
    return true;
  };

  const progress = checklistProgress(checklist);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-6">
        <StageBar deal={deal} busy={busy} run={run} />
        <Offers deal={deal} busy={busy} run={run} />
      </div>
      <aside className="flex flex-col gap-6">
        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="mb-3 text-ui font-semibold">Details</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-ui">
            <Fact k="Client" v={deal.lead ? <Link className="underline" href={`/app/leads/${deal.lead.code}`}>{deal.client.name}</Link> : deal.client.name} />
            <Fact k="Agent" v={deal.agent?.name ?? 'Not set'} />
            <Fact k="Type" v={DEAL_TYPE_LABEL[deal.dealType]} />
            <Fact k={rent ? 'Rent' : 'Value'} v={<span data-testid="deal-value">{money(deal.valuePaise)}</span>} />
            {deal.listing && <Fact k="Listing" v={<Link className="underline" href={`/app/listings?code=${deal.listing.code}`}>{deal.listing.code}</Link>} />}
            {deal.unit && <Fact k="Unit" v={<Link className="underline" href={`/app/projects/${deal.unit.projectId}/inventory?unit=${deal.unit.id}`}>{deal.unit.label}</Link>} />}
            <Fact k="Token" v={deal.tokenPaise ? formatINR(deal.tokenPaise) : 'Not received'} />
            <Fact k="Close by" v={deal.expectedCloseDate ? formatDate(deal.expectedCloseDate) : 'Not set'} />
          </dl>
          {editable && <QuickFields deal={deal} busy={busy} run={run} />}
        </section>
        <section className="rounded-lg border border-border bg-surface p-4" data-testid="deal-checklist">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-ui font-semibold">Documents</h2>
            <span className="text-caption text-fg-muted tabular-nums" data-testid="checklist-progress">{progress.done} of {progress.total}</span>
          </div>
          <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full bg-success transition-[width]" style={{ width: `${progress.pct}%` }} />
          </div>
          <ul className="flex flex-col gap-1.5">
            {checklist.map((i) => (
              <li key={i.key}>
                <label className="flex items-center gap-2 text-ui">
                  <Checkbox
                    checked={i.done}
                    disabled={!deal.canEdit || busy}
                    onCheckedChange={async (v) => {
                      const done = v === true;
                      const prev = checklist;
                      setChecklist((c) => c.map((x) => (x.key === i.key ? { ...x, done } : x)));
                      const r = await updateChecklist({ dealId: deal.id, op: { kind: 'toggle', key: i.key, done } });
                      if (!r.ok) {
                        setChecklist(prev);
                        toast.error(r.error);
                      }
                    }}
                    aria-label={i.label}
                  />
                  <span className={cn(i.done && 'text-fg-muted line-through')}>{i.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {deal.canEdit && <AddDoc dealId={deal.id} onAdded={(c) => setChecklist(c)} />}
        </section>
        {deal.notes && (
          <section className="rounded-lg border border-border bg-surface p-4 text-ui">
            <h2 className="mb-1 font-semibold">Notes</h2>
            <p className="whitespace-pre-wrap text-fg-muted">{deal.notes}</p>
          </section>
        )}
      </aside>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-caption text-fg-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}

function StageBar({ deal, busy, run }: { deal: DealDetail; busy: boolean; run: (fn: () => Promise<Result>, ok: string) => Promise<boolean> }) {
  const [lostOpen, setLostOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const open = deal.stages.filter((s) => s.category === 'open');
  const won = deal.stages.find((s) => s.category === 'won');
  const lost = deal.stages.find((s) => s.category === 'lost');
  const current = deal.stages.find((s) => s.id === deal.stageId);
  const idx = open.findIndex((s) => s.id === deal.stageId);
  return (
    <section className="rounded-lg border border-border bg-surface p-4" data-testid="deal-stage">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-ui font-semibold">Stage</h2>
        <Badge variant={deal.status === 'won' ? 'success' : deal.status === 'lost' ? 'danger' : 'brand'} data-testid="deal-status">
          {current?.name ?? 'Unknown'}
        </Badge>
        {deal.status === 'lost' && deal.lostReasonName && <span className="text-caption text-fg-muted">{deal.lostReasonName}</span>}
        {deal.closedAt && <span className="text-caption text-fg-muted">Closed {formatDate(deal.closedAt)}</span>}
      </div>
      <ol className="flex flex-wrap gap-1" aria-label="Stages">
        {open.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              disabled={!deal.canEdit || busy || s.id === deal.stageId}
              onClick={() => run(() => moveDealStage({ dealId: deal.id, stageId: s.id }), `Moved to ${s.name}`)}
              className={cn(
                'rounded-full border px-3 py-1 text-caption disabled:cursor-default',
                s.id === deal.stageId ? 'border-primary bg-primary text-primary-fg' : i < idx ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-border text-fg-muted hover:text-fg',
              )}
            >
              {s.name}
            </button>
          </li>
        ))}
      </ol>
      {deal.canEdit && deal.status === 'open' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {won && (
            <Button size="sm" disabled={busy} onClick={() => run(() => moveDealStage({ dealId: deal.id, stageId: won.id }), 'Deal won')} data-testid="deal-won">
              Mark {won.name.toLowerCase()}
            </Button>
          )}
          {lost && !lostOpen && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setLostOpen(true)}>
              Mark lost
            </Button>
          )}
          {lost && lostOpen && (
            <>
              <select value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 rounded-sm border border-border bg-surface px-2 text-ui" aria-label="Why it was lost">
                <option value="">Why was it lost?</option>
                {deal.lostReasons.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <Button size="sm" variant="danger" disabled={busy || !reason} onClick={() => run(() => moveDealStage({ dealId: deal.id, stageId: lost.id, lostReasonId: reason }), 'Deal marked lost')}>
                Confirm lost
              </Button>
            </>
          )}
        </div>
      )}
      {deal.canEdit && deal.status !== 'open' && open[0] && (
        <Button size="sm" variant="ghost" className="mt-3" disabled={busy} onClick={() => run(() => moveDealStage({ dealId: deal.id, stageId: open[open.length - 1]!.id }), 'Deal reopened')}>
          Reopen
        </Button>
      )}
    </section>
  );
}

function Offers({ deal, busy, run }: { deal: DealDetail; busy: boolean; run: (fn: () => Promise<Result>, ok: string) => Promise<boolean> }) {
  const [client, owner] = partiesFor(deal.dealType);
  const [by, setBy] = React.useState<OfferBy>(client);
  const [amount, setAmount] = React.useState('');
  const [counter, setCounter] = React.useState('');
  const pending = openOffer(deal.offers);
  const accepted = deal.offers.find((o) => o.status === 'accepted');
  const gap = offerGap(deal.dealType, deal.offers);
  const rent = isRentDeal(deal.dealType);
  const editable = deal.canEdit && deal.status === 'open';
  const parse = (t: string) => {
    const p = parseRupees(t);
    if (!p) toast.error('Type an amount like 2.15 Cr, 85 L or 90,000');
    return p;
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-4" data-testid="deal-offers">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-ui font-semibold">Offers</h2>
        {gap !== null && !accepted && (
          <span className="text-caption text-fg-muted" data-testid="offer-gap">
            Gap between {OFFER_BY_LABEL[client].toLowerCase()} and {OFFER_BY_LABEL[owner].toLowerCase()}: <strong className="text-fg">{formatINRCompact(Math.abs(gap))}{rent ? ' a month' : ''}</strong>
          </span>
        )}
      </div>
      {deal.offers.length ? (
        <ol className="relative flex flex-col gap-2 border-l border-border pl-4" data-testid="offer-ladder">
          {deal.offers.map((o) => (
            <OfferRow key={o.id} o={o} rent={rent} />
          ))}
        </ol>
      ) : (
        <p className="text-ui text-fg-muted">No offers yet.</p>
      )}

      {editable && pending && (
        <div className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-3" data-testid="offer-pending">
          <p className="text-ui">
            {OFFER_BY_LABEL[pending.madeBy]} offered <strong>{formatINR(pending.amountPaise)}</strong>. What does the {OFFER_BY_LABEL[pending.madeBy === client ? owner : client].toLowerCase()} say?
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy} onClick={() => run(() => offerAction({ dealId: deal.id, move: { kind: 'accept', offerId: pending.id } }), 'Offer accepted')} data-testid="offer-accept">Accept</Button>
            <Input value={counter} onChange={(e) => setCounter(e.target.value)} placeholder="Counter amount" className="h-8 w-40" aria-label="Counter amount" data-testid="offer-counter-amount" />
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !counter.trim()}
              onClick={async () => {
                const p = parse(counter);
                if (p && (await run(() => offerAction({ dealId: deal.id, move: { kind: 'counter', offerId: pending.id, amountPaise: p } }), 'Counter sent'))) setCounter('');
              }}
              data-testid="offer-counter"
            >
              Counter
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => offerAction({ dealId: deal.id, move: { kind: 'reject', offerId: pending.id } }), 'Offer rejected')}>Reject</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => offerAction({ dealId: deal.id, move: { kind: 'withdraw', offerId: pending.id } }), 'Offer withdrawn')}>Withdrawn</Button>
          </div>
        </div>
      )}

      {editable && !pending && !accepted && (
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const p = parse(amount);
            if (p && (await run(() => offerAction({ dealId: deal.id, move: { kind: 'make', by, amountPaise: p } }), 'Offer recorded'))) setAmount('');
          }}
        >
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            From
            <select value={by} onChange={(e) => setBy(e.target.value as OfferBy)} className="h-9 rounded-sm border border-border bg-surface px-2 text-ui text-fg" data-testid="offer-by">
              <option value={client}>{OFFER_BY_LABEL[client]}</option>
              <option value={owner}>{OFFER_BY_LABEL[owner]}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            Amount{rent ? ' a month' : ''}
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={rent ? '85,000' : '2.15 Cr'} className="w-40" data-testid="offer-amount" />
          </label>
          <Button type="submit" disabled={busy || !amount.trim()} data-testid="offer-make">Record offer</Button>
        </form>
      )}
      {accepted && <p className="mt-3 text-ui text-success-text">Agreed at {formatINR(accepted.amountPaise)}{rent ? ' a month' : ''}.</p>}
    </section>
  );
}

const OFFER_STATUS: Record<OfferDTO['status'], { label: string; v: 'neutral' | 'warning' | 'success' | 'danger' | 'info' }> = {
  made: { label: 'Waiting', v: 'warning' },
  countered: { label: 'Countered', v: 'info' },
  accepted: { label: 'Accepted', v: 'success' },
  rejected: { label: 'Rejected', v: 'danger' },
  withdrawn: { label: 'Withdrawn', v: 'neutral' },
  expired: { label: 'Expired', v: 'neutral' },
};

function OfferRow({ o, rent }: { o: OfferDTO; rent: boolean }) {
  const s = OFFER_STATUS[o.status];
  return (
    <li className="relative" data-testid="offer-row">
      <span className="absolute top-2 -left-[1.3rem] size-2.5 rounded-full border-2 border-surface bg-primary" aria-hidden />
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium">{OFFER_BY_LABEL[o.madeBy]}</span>
        <span className="font-semibold tabular-nums">{formatINR(o.amountPaise)}{rent ? ' a month' : ''}</span>
        <Badge variant={s.v}>{s.label}</Badge>
        <span className="text-caption text-fg-muted">{formatDate(o.createdAt)}{o.createdByName ? `, logged by ${o.createdByName}` : ''}</span>
      </div>
      {o.terms && <p className="text-caption text-fg-muted">{o.terms}</p>}
    </li>
  );
}

function QuickFields({ deal, busy, run }: { deal: DealDetail; busy: boolean; run: (fn: () => Promise<Result>, ok: string) => Promise<boolean> }) {
  const [token, setToken] = React.useState('');
  const [close, setClose] = React.useState(deal.expectedCloseDate ?? '');
  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-caption text-fg-muted">
          Token received
          <Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="1 L" className="h-8" />
        </label>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !token.trim()}
          onClick={() => {
            const p = parseRupees(token);
            if (!p) return toast.error('Type an amount like 1 L or 50,000');
            void run(() => updateDealFields({ dealId: deal.id, tokenPaise: p }), 'Token saved');
          }}
        >
          Save
        </Button>
      </div>
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-caption text-fg-muted">
          Expected close
          <Input type="date" value={close} onChange={(e) => setClose(e.target.value)} className="h-8" />
        </label>
        <Button size="sm" variant="secondary" disabled={busy || close === (deal.expectedCloseDate ?? '')} onClick={() => run(() => updateDealFields({ dealId: deal.id, expectedCloseDate: close || null }), 'Date saved')}>
          Save
        </Button>
      </div>
    </div>
  );
}

function AddDoc({ dealId, onAdded }: { dealId: string; onAdded: (c: ChecklistItem[]) => void }) {
  const [label, setLabel] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (label.trim().length < 2) return;
        setBusy(true);
        const r = await updateChecklist({ dealId, op: { kind: 'add', label } });
        setBusy(false);
        if (!r.ok) return toast.error(r.error);
        onAdded(r.data);
        setLabel('');
      }}
    >
      <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Add a document" className="h-8" aria-label="Add a document" />
      <Button size="sm" variant="secondary" type="submit" disabled={busy}>Add</Button>
    </form>
  );
}
