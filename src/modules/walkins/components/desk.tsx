'use client';
// Front desk: quick add on the left (name, mobile, chips, agent, consent: about 20 seconds), today's visitor log
// on the right, live via realtime. Typing a known mobile shows the re-visit banner before the form is sent.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageCircle, Repeat, UserCheck, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatRelative, formatTime, maskPhone } from '@/lib/format';
import { useRealtime } from '@/lib/realtime/client';
import { cn } from '@/lib/utils';
import { deskAddWalkIn, findVisitor, markAttended, markLeft, reassignWalkIn } from '../actions';
import { BHK_CHIPS, BUDGET_CHIPS, INTENT_CHIPS, bhkApplies, budgetKindFor, type BhkChip, type BudgetChip, type IntentChip } from '../chips';
import type { AreaChip, DeskAgent, VisitorLookup, WalkInRow } from '../queries';
import { WALKIN_CONSENT_TEXT, waitMinutes } from '../service';
import { Chip, ChipGroup, clientUuid } from './chip';

const AVAIL_LABEL: Record<DeskAgent['availability'], string> = { available: 'Available', away: 'Away', on_leave: 'On leave', offline: 'Offline' };
const AVAIL_DOT: Record<DeskAgent['availability'], string> = { available: 'bg-success', away: 'bg-warning', on_leave: 'bg-neutral-400', offline: 'bg-neutral-300' };
const STATUS: Record<WalkInRow['status'], { label: string; variant: 'warning' | 'info' | 'neutral' }> = {
  waiting: { label: 'Waiting', variant: 'warning' },
  with_agent: { label: 'With agent', variant: 'info' },
  left: { label: 'Left', variant: 'neutral' },
};
const MODE_LABEL: Record<WalkInRow['mode'], string> = { kiosk: 'Kiosk', front_desk: 'Desk', qr: 'Door QR' };

export function WalkInsDesk({
  orgId,
  rows,
  agents,
  areas,
  canCreate,
  canEdit,
  canPickAgent,
}: {
  orgId: string;
  rows: WalkInRow[];
  agents: DeskAgent[];
  areas: AreaChip[];
  canCreate: boolean;
  canEdit: boolean;
  canPickAgent: boolean;
}) {
  const router = useRouter();
  const refreshSoon = React.useRef<number | null>(null);
  useRealtime(`org:${orgId}`, (e) => {
    if (e.event !== 'walkin.created' && e.event !== 'walkin.updated') return;
    if (refreshSoon.current) window.clearTimeout(refreshSoon.current);
    refreshSoon.current = window.setTimeout(() => router.refresh(), 150);
  });

  const waiting = rows.filter((r) => r.status === 'waiting').length;
  const withAgent = rows.filter((r) => r.status === 'with_agent').length;
  const sent = rows.filter((r) => r.whatsappSent).length;

  return (
    <div className="grid gap-4 px-4 pb-16 md:px-6 lg:grid-cols-[minmax(0,26rem)_1fr]">
      {canCreate ? <QuickAdd agents={agents} areas={areas} canPickAgent={canPickAgent} onAdded={() => router.refresh()} /> : null}
      <section aria-labelledby="wi-log" className={cn('min-w-0', !canCreate && 'lg:col-span-2')}>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Today" value={rows.length} />
          <Stat label="Waiting" value={waiting} tone={waiting ? 'warning' : undefined} />
          <Stat label="With an agent" value={withAgent} />
          <Stat label="WhatsApp sent" value={sent} />
        </div>
        <h2 id="wi-log" className="sr-only">
          Today&apos;s visitor log
        </h2>
        {rows.length === 0 ? (
          <p className="rounded-md border border-dashed border-border bg-surface px-4 py-10 text-center text-ui text-fg-muted" data-testid="walkin-empty">
            No visitors yet today. Check-ins from the kiosk and the door QR show up here as they happen.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface" data-testid="walkin-log">
            {rows.map((r) => (
              <LogRow key={r.id} row={r} agents={agents} canEdit={canEdit} canPickAgent={canPickAgent} onChanged={() => router.refresh()} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'warning' }) {
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 shadow-xs">
      <div className="text-caption text-fg-muted">{label}</div>
      <div className={cn('tnum font-display text-h3 font-bold', tone === 'warning' ? 'text-warning-text' : 'text-fg')}>{value}</div>
    </div>
  );
}

function LogRow({ row: r, agents, canEdit, canPickAgent, onChanged }: { row: WalkInRow; agents: DeskAgent[]; canEdit: boolean; canPickAgent: boolean; onChanged: () => void }) {
  const [pending, start] = React.useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? 'Could not update');
      else {
        toast.success(ok);
        onChanged();
      }
    });
  const s = STATUS[r.status];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" data-testid="walkin-row">
      <div className="w-14 shrink-0 text-ui-sm text-fg-muted tnum" suppressHydrationWarning>
        {formatTime(r.checkedInAt)}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium text-fg">
          {r.leadId ? (
            <Link href={`/app/leads/${r.leadId}`} className="hover:underline">
              {r.name}
            </Link>
          ) : (
            r.name
          )}
          {r.isRevisit ? (
            <Badge variant="brand" data-testid="walkin-revisit">
              <Repeat className="size-3" aria-hidden /> {r.previousVisits ? `Visit ${r.previousVisits + 1}` : 'Known contact'}
            </Badge>
          ) : null}
          <Badge variant={s.variant}>{s.label}</Badge>
        </p>
        <p className="text-ui-sm text-fg-muted">
          {r.label || 'No requirement'} · {maskPhone(r.phone)} · {MODE_LABEL[r.mode]}
          {r.status === 'waiting' ? <span suppressHydrationWarning> · waiting {waitMinutes(r)} min</span> : null}
          {r.leadCode ? ` · ${r.leadCode}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-2 text-ui-sm">
        {r.whatsappSent ? (
          <span className="inline-flex items-center gap-1 text-success-text" title={`${r.matchCount} matches sent on WhatsApp`}>
            <MessageCircle className="size-4" aria-hidden /> {r.matchCount}
          </span>
        ) : null}
        {canEdit && canPickAgent && r.status !== 'left' ? (
          <select
            aria-label={`Agent for ${r.name}`}
            className="h-8 max-w-44 rounded-sm border border-border bg-surface px-2 text-ui-sm max-md:h-11"
            value={r.agentId ?? ''}
            disabled={pending}
            onChange={(e) => e.target.value && run(() => reassignWalkIn({ id: r.id, agentUserId: e.target.value }), 'Agent changed and notified')}
          >
            {!r.agentId ? <option value="">No agent</option> : null}
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({AVAIL_LABEL[a.availability].toLowerCase()})
              </option>
            ))}
          </select>
        ) : (
          <span className="text-fg-muted">{r.agentName ?? 'No agent'}</span>
        )}
        {canEdit && r.status === 'waiting' ? (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => markAttended({ id: r.id }), `${r.name} is with an agent`)} aria-label={`Mark ${r.name} attended`}>
            <UserCheck aria-hidden /> Attended
          </Button>
        ) : null}
        {canEdit && r.status !== 'left' ? (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => markLeft({ id: r.id }), `${r.name} has left`)} aria-label={`Mark ${r.name} left`}>
            <LogOut aria-hidden /> Left
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function QuickAdd({ agents, areas, canPickAgent, onAdded }: { agents: DeskAgent[]; areas: AreaChip[]; canPickAgent: boolean; onAdded: () => void }) {
  // Generated on first submit (not during render, so prerendering stays deterministic); kept across retries.
  const idRef = React.useRef<string | null>(null);
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [intent, setIntent] = React.useState<IntentChip | null>(null);
  const [bhk, setBhk] = React.useState<BhkChip[]>([]);
  const [budget, setBudget] = React.useState<BudgetChip | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [agentId, setAgentId] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const [marketing, setMarketing] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [known, setKnown] = React.useState<VisitorLookup | null>(null);
  const [pending, start] = React.useTransition();
  const nameRef = React.useRef<HTMLInputElement>(null);

  // Re-visit check as soon as 10 digits are typed.
  const lookedUp = React.useRef('');
  const onPhone = (v: string) => {
    const clean = v.replace(/[^\d+ ]/g, '').slice(0, 15);
    setPhone(clean);
    const digits = clean.replace(/\D/g, '').slice(-10);
    if (digits.length === 10 && lookedUp.current !== digits) {
      lookedUp.current = digits;
      void findVisitor({ phone: digits }).then((res) => {
        if (lookedUp.current !== digits) return;
        const v2 = res.ok ? res.data : null;
        setKnown(v2);
        if (v2?.name) setName((n) => n || v2.name!);
        if (v2?.ownerId && canPickAgent) setAgentId((a) => a || v2.ownerId!);
      });
    } else if (digits.length < 10) {
      lookedUp.current = '';
      setKnown(null);
    }
  };

  const reset = () => {
    idRef.current = null;
    setName('');
    setPhone('');
    setIntent(null);
    setBhk([]);
    setBudget(null);
    setPicked([]);
    setAgentId('');
    setConsent(false);
    setMarketing(true);
    setErrors({});
    setKnown(null);
    lookedUp.current = '';
    nameRef.current?.focus();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Enter the name';
    if (phone.replace(/\D/g, '').length < 10) errs.phone = 'Enter a 10 digit mobile';
    if (!intent) errs.intent = 'Pick what they want';
    if (!consent) errs.consent = 'Visitor consent is needed';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const clientId = (idRef.current ??= clientUuid());
    start(async () => {
      const res = await deskAddWalkIn({
        clientId,
        name: name.trim(),
        phone,
        chips: { intent: intent!, bhk, budget: budget ?? undefined, areas: picked },
        consent: true,
        marketing,
        agentUserId: agentId || undefined,
      });
      if (!res.ok) {
        const fe: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.fieldErrors ?? {})) fe[k] = v[0] ?? '';
        setErrors(fe);
        toast.error(res.error);
        return;
      }
      const d = res.data;
      toast.success(`${name.trim()} checked in${d.agent ? `, with ${d.agent.name}` : ''}`, {
        description: `${d.label}. ${d.whatsappSent ? `WhatsApp sent with ${d.matches.length} ${d.matches.length === 1 ? 'match' : 'matches'}` : 'No WhatsApp sent'} in ${(d.ms.total / 1000).toFixed(1)} s.`,
      });
      reset();
      onAdded();
    });
  };

  const budgetKind = intent ? budgetKindFor(intent) : null;
  const inputCls = 'h-10 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg focus-visible:outline-2 focus-visible:outline-ring max-md:h-11';

  return (
    <form onSubmit={submit} noValidate className="flex h-fit flex-col gap-4 rounded-md border border-border bg-surface p-4 shadow-xs" data-testid="walkin-quick-add" aria-label="Add a walk-in">
      <h2 className="font-display text-h4 font-bold text-fg">Quick add</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-ui-sm font-medium text-fg-muted">Mobile</span>
          <input name="phone" type="tel" inputMode="numeric" value={phone} onChange={(e) => onPhone(e.target.value)} className={inputCls} aria-invalid={!!errors.phone} autoFocus />
          {errors.phone ? <span className="text-caption text-danger-text">{errors.phone}</span> : null}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ui-sm font-medium text-fg-muted">Name</span>
          <input ref={nameRef} name="name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} aria-invalid={!!errors.name} />
          {errors.name ? <span className="text-caption text-danger-text">{errors.name}</span> : null}
        </label>
      </div>
      {known ? (
        <p className="flex items-start gap-2 rounded-sm bg-brand-50 px-3 py-2 text-ui-sm text-brand-800 dark:bg-surface-raised dark:text-fg" data-testid="walkin-known" role="status">
          <Repeat className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {known.previousVisits
              ? `Returning visitor: ${known.previousVisits} earlier ${known.previousVisits === 1 ? 'visit' : 'visits'}${known.lastVisitAt ? `, last ${formatRelative(known.lastVisitAt)}` : ''}.`
              : 'Known contact, first walk-in.'}
            {known.leadCode ? ` Lead ${known.leadCode}` : ''}
            {known.ownerName ? `, owner ${known.ownerName}.` : ''}
          </span>
        </p>
      ) : null}

      <ChipGroup id="qa-intent" label="Looking to">
        {INTENT_CHIPS.map((c) => (
          <Chip
            key={c.id}
            pressed={intent === c.id}
            testId={`qa-intent-${c.id}`}
            onToggle={() => {
              setIntent(c.id);
              if (!bhkApplies(c.id)) setBhk([]);
              setBudget(null);
            }}
          >
            {c.label}
          </Chip>
        ))}
      </ChipGroup>
      {errors.intent ? <span className="-mt-3 text-caption text-danger-text">{errors.intent}</span> : null}
      {intent && bhkApplies(intent) ? (
        <ChipGroup id="qa-bhk" label="Size">
          {BHK_CHIPS.map((c) => (
            <Chip key={c.id} pressed={bhk.includes(c.id)} testId={`qa-bhk-${c.id}`} onToggle={() => setBhk((b) => (b.includes(c.id) ? b.filter((x) => x !== c.id) : [...b, c.id]))}>
              {c.label}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      {budgetKind ? (
        <ChipGroup id="qa-budget" label={budgetKind === 'rent' ? 'Rent' : 'Budget'}>
          {BUDGET_CHIPS[budgetKind].map((c) => (
            <Chip key={c.id} pressed={budget === c.id} testId={`qa-budget-${c.id}`} onToggle={() => setBudget((b) => (b === c.id ? null : c.id))}>
              {c.label}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      {intent ? (
        <ChipGroup id="qa-areas" label="Areas">
          {areas.map((a) => (
            <Chip key={a.id} pressed={picked.includes(a.id)} testId={`qa-area-${a.name}`} onToggle={() => setPicked((p) => (p.includes(a.id) ? p.filter((x) => x !== a.id) : p.length >= 6 ? p : [...p, a.id]))}>
              {a.name}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}

      {canPickAgent ? (
        <label className="flex flex-col gap-1">
          <span className="text-ui-sm font-medium text-fg-muted">Agent</span>
          <select name="agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} className={inputCls} data-testid="qa-agent">
            <option value="">Auto (routing rules)</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}, {AVAIL_LABEL[a.availability].toLowerCase()}
                {a.withVisitors ? `, with ${a.withVisitors}` : ''}
              </option>
            ))}
          </select>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted">
            {agents.slice(0, 6).map((a) => (
              <span key={a.id} className="inline-flex items-center gap-1">
                <span className={cn('size-2 rounded-full', AVAIL_DOT[a.availability])} aria-hidden />
                {a.name.split(' ')[0]}
              </span>
            ))}
          </span>
        </label>
      ) : null}

      <label className="flex items-start gap-2 text-ui-sm text-fg">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" name="consent" aria-invalid={!!errors.consent} />
        <span>Visitor agreed: &quot;{WALKIN_CONSENT_TEXT}&quot;</span>
      </label>
      {errors.consent ? <span className="-mt-3 text-caption text-danger-text">{errors.consent}</span> : null}
      <label className="flex items-start gap-2 text-ui-sm text-fg-muted">
        <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" name="marketing" />
        <span>Also OK with matching properties on WhatsApp</span>
      </label>
      <Button type="submit" disabled={pending} data-testid="qa-submit">
        {pending ? 'Checking in' : 'Check in and send matches'}
      </Button>
    </form>
  );
}
