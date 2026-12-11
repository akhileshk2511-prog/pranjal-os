'use client';
// Lead routing settings: plain-language rule cards (drag to reorder, on/off), a sentence editor with inline token
// pickers, org defaults, and a "Test a lead" simulator that runs the real evaluator without saving.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FlaskConical, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { formatTime } from '@/lib/format';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import {
  reorderRules,
  saveRoutingDefaults,
  saveRule,
  setRuleDeleted,
  simulateRouting,
  toggleRule,
  type SimulationResult,
} from '../actions';
import type { AssignStats, RoutingOptions } from '../queries';
import type { RuleInput } from '../schema';
import { describeRule } from '../service';
import { STRATEGIES, STRATEGY_LABEL, type Rule, type RuleConditions, type Strategy } from '../types';

const INTENTS = [
  { id: 'buy', name: 'buy' },
  { id: 'rent', name: 'rent' },
  { id: 'lease', name: 'lease' },
  { id: 'invest', name: 'invest' },
  { id: 'sell', name: 'sell' },
  { id: 'let_out', name: 'let out' },
];
const LANGUAGES = ['English', 'Hindi', 'Marathi', 'Gujarati'].map((l) => ({ id: l.toLowerCase(), name: l }));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LAKH = 100_000 * 100; // paise in one lakh rupees

type Draft = {
  id?: string;
  name: string;
  isActive: boolean;
  conditions: RuleConditions;
  strategy: Strategy;
  targetUserId: string | null;
  targetTeamId: string | null;
  targetUserIds: string[];
  weights: Record<string, number>;
  respectAvailability: boolean;
  stickiness: boolean;
  capPerUser: string;
  fallbackUserId: string | null;
  slaMinutes: string;
};

const EMPTY: Draft = {
  name: '',
  isActive: true,
  conditions: {},
  strategy: 'specific_user',
  targetUserId: null,
  targetTeamId: null,
  targetUserIds: [],
  weights: {},
  respectAvailability: true,
  stickiness: true,
  capPerUser: '',
  fallbackUserId: null,
  slaMinutes: '',
};

function toDraft(r: Rule): Draft {
  return {
    id: r.id,
    name: r.name,
    isActive: r.isActive,
    conditions: r.conditions,
    strategy: r.strategy,
    targetUserId: r.targetUserId,
    targetTeamId: r.targetTeamId,
    targetUserIds: r.targetUserIds,
    weights: r.weights ?? {},
    respectAvailability: r.respectAvailability,
    stickiness: r.stickiness,
    capPerUser: r.capPerUser?.toString() ?? '',
    fallbackUserId: r.fallbackUserId,
    slaMinutes: r.slaMinutes?.toString() ?? '',
  };
}

function toInput(d: Draft): RuleInput {
  const c = { ...d.conditions };
  for (const k of ['sourceIds', 'intents', 'microMarketIds', 'languages'] as const) if (c[k] && c[k]!.length === 0) delete c[k];
  return {
    id: d.id,
    name: d.name,
    isActive: d.isActive,
    conditions: c as RuleInput['conditions'],
    strategy: d.strategy,
    targetUserId: d.targetUserId,
    targetTeamId: d.targetTeamId,
    targetUserIds: d.targetUserIds,
    weights: d.strategy === 'weighted' ? d.weights : null,
    respectAvailability: d.respectAvailability,
    stickiness: d.stickiness,
    capPerUser: d.capPerUser ? Number(d.capPerUser) : null,
    fallbackUserId: d.fallbackUserId,
    slaMinutes: d.slaMinutes ? Number(d.slaMinutes) : null,
  };
}

function useNames(o: RoutingOptions) {
  return React.useMemo(
    () => ({
      sources: Object.fromEntries(o.sources.map((s) => [s.id, s.name])),
      microMarkets: Object.fromEntries(o.microMarkets.map((m) => [m.id, m.name])),
      users: Object.fromEntries(o.users.map((u) => [u.id, u.name])),
      teams: Object.fromEntries(o.teams.map((t) => [t.id, t.name])),
    }),
    [o],
  );
}

function statsLine(s: AssignStats | null): string {
  if (!s || s.count7d === 0) return 'No automatic assignments in the last 7 days yet.';
  const ms = s.avgMs != null ? `${s.avgMs} ms average decision time` : null;
  const p95 = s.p95Ms != null ? `${s.p95Ms} ms at the 95th percentile` : null;
  return `${s.count7d} assignments in the last 7 days: ${[ms, p95].filter(Boolean).join(', ')}.`;
}

export function RuleBuilder({
  rules: initial,
  options,
  defaults,
  stats: initialStats,
  canEdit,
}: {
  rules: Rule[];
  options: RoutingOptions;
  defaults: { fallbackUserId: string | null; slaMinutes: number };
  stats: AssignStats;
  canEdit: boolean;
}) {
  const router = useRouter();
  const names = useNames(options);
  const [rules, setRules] = React.useState(initial);
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRules(initial);
  }
  const [stats, setStats] = React.useState<AssignStats | null>(initialStats);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = rules.findIndex((r) => r.id === e.active.id);
    const to = rules.findIndex((r) => r.id === e.over!.id);
    const next = arrayMove(rules, from, to);
    const before = rules;
    setRules(next);
    startTransition(async () => {
      const res = await reorderRules({ ids: next.map((r) => r.id) });
      if (!res.ok) {
        setRules(before);
        toast.error(res.error);
      } else router.refresh();
    });
  };

  const toggle = (r: Rule, isActive: boolean) => {
    setRules((rs) => rs.map((x) => (x.id === r.id ? { ...x, isActive } : x)));
    startTransition(async () => {
      const res = await toggleRule({ id: r.id, isActive });
      if (!res.ok) {
        setRules((rs) => rs.map((x) => (x.id === r.id ? { ...x, isActive: !isActive } : x)));
        toast.error(res.error);
      } else toast.success(isActive ? `"${r.name}" is on` : `"${r.name}" is off`);
    });
  };

  const remove = (r: Rule) => {
    const before = rules;
    setRules((rs) => rs.filter((x) => x.id !== r.id));
    startTransition(async () => {
      const res = await setRuleDeleted({ id: r.id, deleted: true });
      if (!res.ok) {
        setRules(before);
        toast.error(res.error);
        return;
      }
      toast(`Deleted "${r.name}"`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            const undo = await setRuleDeleted({ id: r.id, deleted: false });
            if (undo.ok) router.refresh();
            else toast.error(undo.error);
          },
        },
      });
      router.refresh();
    });
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    startTransition(async () => {
      const res = await saveRule(toInput(draft));
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setStats(res.data.stats);
      toast.success(draft.id ? 'Rule updated' : 'Rule created', { description: statsLine(res.data.stats) });
      setDraft(null);
      router.refresh();
    });
  };

  return (
    <>
      <BackToSettings />
      <PageHeader
        title="Lead routing"
        description="Rules run top to bottom. The first rule that fits a new lead decides who gets it."
        actions={
          canEdit ? (
            <Button onClick={() => (setErrors({}), setDraft({ ...EMPTY }))}>
              <Plus /> New rule
            </Button>
          ) : null
        }
      />
      <SettingsBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {!canEdit ? <ReadOnlyNote /> : null}
          <p className="text-ui-sm text-fg-muted" data-testid="routing-stats">
            {statsLine(stats)}
          </p>
          {rules.length === 0 ? (
            <EmptyState title="No routing rules yet" description="Without rules, new leads go to the fallback owner or the least busy agent." />
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={rules.map((r) => r.id)} strategy={verticalListSortingStrategy}>
                <ol className="flex flex-col gap-2" aria-label="Routing rules in priority order">
                  {rules.map((r, i) => (
                    <RuleCard
                      key={r.id}
                      rule={r}
                      index={i}
                      sentence={describeRule(r, names)}
                      canEdit={canEdit}
                      onToggle={(v) => toggle(r, v)}
                      onEdit={() => (setErrors({}), setDraft(toDraft(r)))}
                      onDelete={() => remove(r)}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
          <Defaults options={options} defaults={defaults} canEdit={canEdit} />
        </div>
        <Simulator options={options} />
      </SettingsBody>

      <Sheet open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{draft?.id ? 'Edit rule' : 'New rule'}</SheetTitle>
            <SheetDescription>Click the underlined words to change them.</SheetDescription>
          </SheetHeader>
          {draft ? (
            <form onSubmit={save} className="flex flex-col gap-5 px-4 pb-6">
              <Field id="rule-name" label="Rule name" error={errors.name}>
                <Input id="rule-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Website leads in Lokhandwala" />
              </Field>
              <Sentence draft={draft} setDraft={setDraft} options={options} names={names} errors={errors} />
              <Advanced draft={draft} setDraft={setDraft} options={options} />
              <DraftTest draft={draft} options={options} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending}>
                  Save rule
                </Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function RuleCard({
  rule,
  index,
  sentence,
  canEdit,
  onToggle,
  onEdit,
  onDelete,
}: {
  rule: Rule;
  index: number;
  sentence: string;
  canEdit: boolean;
  onToggle: (v: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: rule.id, disabled: !canEdit });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="rule-card"
      data-rule-name={rule.name}
      className={`flex items-start gap-3 rounded-md border border-border bg-surface p-3 ${isDragging ? 'z-10 shadow-lg' : ''} ${rule.isActive ? '' : 'opacity-60'}`}
    >
      {canEdit ? (
        <button type="button" className="mt-0.5 cursor-grab touch-none text-fg-muted hover:text-fg" aria-label={`Drag to reorder ${rule.name}`} {...attributes} {...listeners}>
          <GripVertical className="size-4" />
        </button>
      ) : null}
      <span className="mt-0.5 w-5 text-ui-sm tabular-nums text-fg-muted">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-fg">{rule.name}</p>
          <Badge variant="brand">{STRATEGY_LABEL[rule.strategy]}</Badge>
          {rule.capPerUser ? <Badge variant="neutral">Cap {rule.capPerUser}</Badge> : null}
          {rule.slaMinutes ? <Badge variant="neutral">SLA {rule.slaMinutes} min</Badge> : null}
        </div>
        <p className="mt-1 text-ui text-fg-muted">{sentence}</p>
      </div>
      <div className="flex items-center gap-1">
        <Switch checked={rule.isActive} onCheckedChange={onToggle} disabled={!canEdit} aria-label={`${rule.name} on or off`} />
        {canEdit ? (
          <>
            <Button variant="ghost" size="icon" onClick={onEdit} aria-label={`Edit ${rule.name}`}>
              <Pencil />
            </Button>
            <Button variant="ghost" size="icon" onClick={onDelete} aria-label={`Delete ${rule.name}`}>
              <Trash2 />
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function Token({ label, empty, children, testId }: { label: string; empty: boolean; children: React.ReactNode; testId: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={testId}
          className={`mx-0.5 rounded-xs border-b-2 border-dashed px-0.5 font-medium hover:bg-neutral-50 dark:hover:bg-surface-raised ${empty ? 'border-border text-fg-muted' : 'border-primary text-primary'}`}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        {children}
      </PopoverContent>
    </Popover>
  );
}

type Names = ReturnType<typeof useNames>;

function Sentence({
  draft,
  setDraft,
  options,
  names,
  errors,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  options: RoutingOptions;
  names: Names;
  errors: FieldErrors;
}) {
  const c = draft.conditions;
  const setC = (patch: Partial<RuleConditions>) => setDraft({ ...draft, conditions: { ...c, ...patch } });
  const list = (ids: string[] | undefined, map: Record<string, string>, any: string) => (ids?.length ? ids.map((i) => map[i] ?? '?').join(' or ') : any);
  const agents = options.users;
  const budget =
    c.budgetMinPaise != null || c.budgetMaxPaise != null
      ? `${c.budgetMinPaise != null ? `${c.budgetMinPaise / LAKH} L` : 'any'} to ${c.budgetMaxPaise != null ? `${c.budgetMaxPaise / LAKH} L` : 'any'}`
      : 'any budget';
  const target =
    draft.strategy === 'specific_user'
      ? draft.targetUserId
        ? (names.users[draft.targetUserId] ?? 'a person')
        : 'pick a person'
      : draft.strategy === 'team_queue'
        ? draft.targetTeamId
          ? `the ${names.teams[draft.targetTeamId]} team`
          : 'pick a team'
        : draft.strategy === 'sticky_previous_owner'
          ? 'the previous owner'
          : draft.targetUserIds.length
            ? list(draft.targetUserIds, names.users, '')
            : draft.targetTeamId
              ? `the ${names.teams[draft.targetTeamId]} team`
              : 'all agents';

  return (
    <div className="rounded-md border border-border bg-neutral-50 p-4 text-body leading-9 dark:bg-surface-raised" data-testid="rule-sentence">
      When a lead comes from
      <Token testId="token-source" label={list(c.sourceIds, names.sources, 'any source')} empty={!c.sourceIds?.length}>
        <CheckList id="t-sources" options={options.sources} value={c.sourceIds ?? []} onChange={(v) => setC({ sourceIds: v })} />
      </Token>
      wanting to
      <Token testId="token-intent" label={c.intents?.length ? c.intents.join(' or ') : 'do anything'} empty={!c.intents?.length}>
        <CheckList id="t-intents" options={INTENTS} value={c.intents ?? []} onChange={(v) => setC({ intents: v })} />
      </Token>
      in
      <Token testId="token-locality" label={list(c.microMarketIds, names.microMarkets, 'any locality')} empty={!c.microMarketIds?.length}>
        <CheckList id="t-mm" options={options.microMarkets} value={c.microMarketIds ?? []} onChange={(v) => setC({ microMarketIds: v })} />
      </Token>
      with
      <Token testId="token-budget" label={budget} empty={budget === 'any budget'}>
        <div className="grid grid-cols-2 gap-2">
          <Field id="t-bmin" label="From (lakh)">
            <Input
              id="t-bmin"
              type="number"
              min={0}
              value={c.budgetMinPaise != null ? c.budgetMinPaise / LAKH : ''}
              onChange={(e) => setC({ budgetMinPaise: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * LAKH) })}
            />
          </Field>
          <Field id="t-bmax" label="To (lakh)">
            <Input
              id="t-bmax"
              type="number"
              min={0}
              value={c.budgetMaxPaise != null ? c.budgetMaxPaise / LAKH : ''}
              onChange={(e) => setC({ budgetMaxPaise: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * LAKH) })}
            />
          </Field>
        </div>
        <p className="mt-2 text-caption text-fg-muted">For rentals this is the monthly rent.</p>
      </Token>
      during
      <Token testId="token-hours" label={c.hours ? `${c.hours.from} to ${c.hours.to}` : 'any time'} empty={!c.hours}>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-ui">
            <input
              type="checkbox"
              checked={!!c.hours}
              onChange={(e) => setC({ hours: e.target.checked ? { days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00' } : undefined })}
            />
            Only during these hours
          </label>
          {c.hours ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Input type="time" aria-label="From" value={c.hours.from} onChange={(e) => setC({ hours: { ...c.hours!, from: e.target.value } })} />
                <Input type="time" aria-label="To" value={c.hours.to} onChange={(e) => setC({ hours: { ...c.hours!, to: e.target.value } })} />
              </div>
              <div className="flex flex-wrap gap-1">
                {DAYS.map((d, i) => {
                  const on = c.hours!.days.includes(i);
                  return (
                    <Button
                      key={d}
                      type="button"
                      size="sm"
                      variant={on ? 'primary' : 'secondary'}
                      onClick={() => setC({ hours: { ...c.hours!, days: on ? c.hours!.days.filter((x) => x !== i) : [...c.hours!.days, i].sort() } })}
                    >
                      {d}
                    </Button>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      </Token>
      , assign to
      <Token testId="token-strategy" label={STRATEGY_LABEL[draft.strategy].toLowerCase()} empty={false}>
        <NativeSelect aria-label="How to pick" value={draft.strategy} onChange={(e) => setDraft({ ...draft, strategy: e.target.value as Strategy })}>
          {STRATEGIES.map((s) => (
            <option key={s} value={s}>
              {STRATEGY_LABEL[s]}
            </option>
          ))}
        </NativeSelect>
      </Token>
      :
      <Token testId="token-target" label={target} empty={target.startsWith('pick')}>
        {draft.strategy === 'specific_user' ? (
          <NativeSelect aria-label="Person" value={draft.targetUserId ?? ''} onChange={(e) => setDraft({ ...draft, targetUserId: e.target.value || null })}>
            <option value="">Pick a person</option>
            {agents.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </NativeSelect>
        ) : draft.strategy === 'sticky_previous_owner' ? (
          <p className="text-ui text-fg-muted">The person who handled this contact last time.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <Field id="t-team" label="Team">
              <NativeSelect id="t-team" value={draft.targetTeamId ?? ''} onChange={(e) => setDraft({ ...draft, targetTeamId: e.target.value || null })}>
                <option value="">{draft.strategy === 'team_queue' ? 'Pick a team' : 'No team'}</option>
                {options.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {draft.strategy !== 'team_queue' ? (
              <Field id="t-people" label="Or these people">
                <CheckList id="t-people" options={agents} value={draft.targetUserIds} onChange={(v) => setDraft({ ...draft, targetUserIds: v })} />
              </Field>
            ) : null}
            {draft.strategy === 'weighted' && draft.targetUserIds.length ? (
              <div className="flex flex-col gap-1">
                <p className="text-ui-sm font-medium">Weights (1 to 10)</p>
                {draft.targetUserIds.map((id) => (
                  <label key={id} className="flex items-center justify-between gap-2 text-ui">
                    {names.users[id]}
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      className="w-20"
                      value={draft.weights[id] ?? 1}
                      onChange={(e) => setDraft({ ...draft, weights: { ...draft.weights, [id]: Math.max(1, Math.min(10, Number(e.target.value) || 1)) } })}
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </Token>
      .
      {errors.targetUserId || errors.targetTeamId ? (
        <p role="alert" className="text-ui-sm text-danger-text">
          {(errors.targetUserId ?? errors.targetTeamId)?.[0]}
        </p>
      ) : null}
    </div>
  );
}

function Advanced({ draft, setDraft, options }: { draft: Draft; setDraft: (d: Draft) => void; options: RoutingOptions }) {
  const c = draft.conditions;
  const f = c.candidateFilter ?? {};
  const setF = (patch: Partial<NonNullable<RuleConditions['candidateFilter']>>) =>
    setDraft({ ...draft, conditions: { ...c, candidateFilter: { ...f, ...patch } } });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="r-cap" label="Max open leads per person" hint="Leave empty for no cap">
        <Input id="r-cap" type="number" min={1} value={draft.capPerUser} onChange={(e) => setDraft({ ...draft, capPerUser: e.target.value })} />
      </Field>
      <Field id="r-sla" label="First contact within (working minutes)" hint="Empty uses the default">
        <Input id="r-sla" type="number" min={1} value={draft.slaMinutes} onChange={(e) => setDraft({ ...draft, slaMinutes: e.target.value })} />
      </Field>
      <Field id="r-fallback" label="If nobody fits, give to">
        <NativeSelect id="r-fallback" value={draft.fallbackUserId ?? ''} onChange={(e) => setDraft({ ...draft, fallbackUserId: e.target.value || null })}>
          <option value="">Try the next rule</option>
          {options.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="r-lang" label="Lead language">
        <CheckList id="r-lang" options={LANGUAGES} value={c.languages ?? []} onChange={(v) => setDraft({ ...draft, conditions: { ...c, languages: v } })} />
      </Field>
      <div className="flex flex-col gap-2 sm:col-span-2">
        {[
          ['Returning contacts go to their previous owner', draft.stickiness, (v: boolean) => setDraft({ ...draft, stickiness: v })],
          ['Skip people who are away or on leave', draft.respectAvailability, (v: boolean) => setDraft({ ...draft, respectAvailability: v })],
          ['Only NRI leads', !!c.isNri, (v: boolean) => setDraft({ ...draft, conditions: { ...c, isNri: v || undefined } })],
          ['Only people who cover the lead’s locality (territory)', !!f.territory, (v: boolean) => setF({ territory: v || undefined })],
          ['Only people who speak the lead’s language', !!f.language, (v: boolean) => setF({ language: v || undefined })],
        ].map(([label, checked, on]) => (
          <label key={label as string} className="flex items-center justify-between gap-3 text-ui">
            {label as string}
            <Switch checked={checked as boolean} onCheckedChange={on as (v: boolean) => void} />
          </label>
        ))}
        <Field id="r-skill" label="Required skill (optional)" hint="For example commercial, luxury, nri">
          <Input id="r-skill" value={f.skill ?? ''} onChange={(e) => setF({ skill: e.target.value || undefined })} />
        </Field>
      </div>
    </div>
  );
}

// ---------- simulator ----------

type SimForm = { sourceId: string; intent: string; microMarketId: string; budgetLakh: string; at: string };

function nowLocal(): string {
  const d = new Date(Date.now() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

function SimFields({ form, setForm, options }: { form: SimForm; setForm: (f: SimForm) => void; options: RoutingOptions }) {
  return (
    <div className="grid gap-3">
      <Field id="sim-source" label="Source">
        <NativeSelect id="sim-source" value={form.sourceId} onChange={(e) => setForm({ ...form, sourceId: e.target.value })}>
          <option value="">Any</option>
          {options.sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="sim-intent" label="Wants to">
        <NativeSelect id="sim-intent" value={form.intent} onChange={(e) => setForm({ ...form, intent: e.target.value })}>
          <option value="">Not known</option>
          {INTENTS.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="sim-locality" label="Locality">
        <NativeSelect id="sim-locality" value={form.microMarketId} onChange={(e) => setForm({ ...form, microMarketId: e.target.value })}>
          <option value="">Not known</option>
          {options.microMarkets.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field id="sim-budget" label="Budget (lakh)">
          <Input id="sim-budget" type="number" min={0} value={form.budgetLakh} onChange={(e) => setForm({ ...form, budgetLakh: e.target.value })} />
        </Field>
        <Field id="sim-at" label="Arrives at (IST)">
          <Input id="sim-at" type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

function simPayload(form: SimForm) {
  return {
    sourceId: form.sourceId || null,
    intent: form.intent || null,
    microMarketId: form.microMarketId || null,
    budgetPaise: form.budgetLakh ? Math.round(Number(form.budgetLakh) * LAKH) : null,
    at: form.at ? `${form.at}:00+05:30` : null,
  };
}

function SimResult({ r }: { r: SimulationResult }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3" data-testid="simulator-result" aria-live="polite">
      <p className="font-medium text-fg">
        {r.userName ? (
          <>
            Would go to <span data-testid="simulator-assignee">{r.userName}</span>
          </>
        ) : (
          'Nobody is available: it would wait as an orphan lead'
        )}
      </p>
      <p className="text-ui-sm text-fg-muted">
        {r.ruleName ? `Matched rule: ${r.ruleName}` : r.reason === 'sticky' ? 'Returning contact' : 'No rule matched: fallback'}
        {r.slaDueAt ? `. First contact due by ${formatTime(r.slaDueAt)}` : ''}. Decided in {r.ms} ms.
      </p>
      <ul className="list-disc pl-5 text-ui-sm text-fg-muted">
        {r.explanation.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

function Simulator({ options }: { options: RoutingOptions }) {
  const [form, setForm] = React.useState<SimForm>({ sourceId: '', intent: '', microMarketId: '', budgetLakh: '', at: '' });
  const [result, setResult] = React.useState<SimulationResult | null>(null);
  const [pending, startTransition] = React.useTransition();
  // The clock is read after mount so server and client markup agree.
  React.useEffect(() => {
    const id = setTimeout(() => setForm((f) => (f.at ? f : { ...f, at: nowLocal() })), 0);
    return () => clearTimeout(id);
  }, []);
  const run = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await simulateRouting(simPayload(form));
      if (!res.ok) toast.error(res.error);
      else setResult(res.data);
    });
  };
  return (
    <Card className="h-fit lg:sticky lg:top-4" data-testid="simulator">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="size-4" /> Test a lead
        </CardTitle>
        <CardDescription>See who would get it. Nothing is saved.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={run} className="flex flex-col gap-3">
          <SimFields form={form} setForm={setForm} options={options} />
          <Button type="submit" disabled={pending}>
            Test
          </Button>
          {result ? <SimResult r={result} /> : null}
        </form>
      </CardContent>
    </Card>
  );
}

function DraftTest({ draft, options }: { draft: Draft; options: RoutingOptions }) {
  const [form, setForm] = React.useState<SimForm>({
    sourceId: draft.conditions.sourceIds?.[0] ?? '',
    intent: draft.conditions.intents?.[0] ?? '',
    microMarketId: draft.conditions.microMarketIds?.[0] ?? '',
    budgetLakh: '',
    at: nowLocal(),
  });
  const [result, setResult] = React.useState<SimulationResult | null>(null);
  const [pending, startTransition] = React.useTransition();
  const run = () =>
    startTransition(async () => {
      const res = await simulateRouting({ ...simPayload(form), draft: { ...toInput(draft), name: draft.name || 'This rule' } });
      if (!res.ok) toast.error(res.error);
      else setResult(res.data);
    });
  return (
    <details className="rounded-md border border-border p-3">
      <summary className="cursor-pointer text-ui font-medium">Test this rule before saving</summary>
      <div className="mt-3 flex flex-col gap-3">
        <SimFields form={form} setForm={setForm} options={options} />
        <Button type="button" variant="secondary" onClick={run} disabled={pending}>
          Test this rule
        </Button>
        {result ? <SimResult r={result} /> : null}
      </div>
    </details>
  );
}

function Defaults({ options, defaults, canEdit }: { options: RoutingOptions; defaults: { fallbackUserId: string | null; slaMinutes: number }; canEdit: boolean }) {
  const [v, setV] = React.useState({ fallbackUserId: defaults.fallbackUserId ?? '', slaMinutes: String(defaults.slaMinutes) });
  const [pending, startTransition] = React.useTransition();
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveRoutingDefaults({ fallbackUserId: v.fallbackUserId || null, slaMinutes: Number(v.slaMinutes) || 5 });
      if (res.ok) toast.success('Routing defaults saved');
      else toast.error(res.error);
    });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Defaults</CardTitle>
        <CardDescription>Used when no rule fits, and for rules without their own first-contact time.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <Field id="d-fallback" label="Fallback owner">
            <NativeSelect id="d-fallback" disabled={!canEdit} value={v.fallbackUserId} onChange={(e) => setV({ ...v, fallbackUserId: e.target.value })}>
              <option value="">Least busy available agent</option>
              {options.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="d-sla" label="First contact (minutes)">
            <Input id="d-sla" type="number" min={1} disabled={!canEdit} value={v.slaMinutes} onChange={(e) => setV({ ...v, slaMinutes: e.target.value })} />
          </Field>
          {canEdit ? (
            <Button type="submit" variant="secondary" disabled={pending}>
              Save
            </Button>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
