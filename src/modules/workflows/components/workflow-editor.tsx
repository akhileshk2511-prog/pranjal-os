'use client';
// Automation editor: palette and step list on the left, canvas in the middle, step settings and test runs on the right.
// Adding a step from the palette links it after the selected step, so a workflow can be built without dragging.
import * as React from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { cn } from '@/lib/utils';
import { saveWorkflow, setWorkflowStatus } from '../actions';
import {
  ACTION_LABEL, ACTION_TYPES, CONDITION_FIELDS, OP_LABEL, TRIGGER_LABEL, UPDATE_FIELDS, describeNode, validateGraph,
  type ActionType, type ConditionField, type ConditionOp, type NodeKind, type UpdateField, type WorkflowGraph, type WorkflowNode,
} from '../graph';
import type { EditorOptions, RunRow, WorkflowDetail } from '../queries';
import type { FlowCanvasProps } from './flow-canvas';
import { RunPanel } from './run-panel';

const FlowCanvas = dynamic<FlowCanvasProps>(() => import('./flow-canvas'), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

const STATUS_LABEL = { active: 'On', paused: 'Paused', draft: 'Draft', archived: 'Archived' } as const;
const STATUS_BADGE = { active: 'success', paused: 'warning', draft: 'neutral', archived: 'neutral' } as const;

const PALETTE: { kind: Exclude<NodeKind, 'trigger' | 'ai'>; label: string; config: Record<string, unknown> }[] = [
  { kind: 'action', label: 'Action', config: { type: 'send_template', channel: 'whatsapp', templateId: '' } },
  { kind: 'wait', label: 'Wait', config: { amount: 1, unit: 'days' } },
  { kind: 'condition', label: 'Condition', config: { field: 'lead.status', op: 'eq', value: 'new' } },
  { kind: 'branch', label: 'A/B split', config: { percentA: 50 } },
];

function nextId(g: WorkflowGraph, kind: string): string {
  let i = g.nodes.length;
  let id = `${kind}_${i}`;
  while (g.nodes.some((n) => n.id === id)) id = `${kind}_${++i}`;
  return id;
}

/** First free output of a node: the plain output, or yes/no, a/b in that order. */
function freeOutput(g: WorkflowGraph, n: WorkflowNode): { ok: boolean; label?: string } {
  const used = g.edges.filter((e) => e.from === n.id).map((e) => e.label ?? '');
  const options = n.kind === 'condition' ? ['yes', 'no'] : n.kind === 'branch' ? ['a', 'b'] : [''];
  const free = options.find((o) => !used.includes(o));
  return free === undefined ? { ok: false } : { ok: true, label: free || undefined };
}

export function WorkflowEditor({ wf, options, canEdit, initialRuns }: { wf: WorkflowDetail; options: EditorOptions; canEdit: boolean; initialRuns: RunRow[] }) {
  const router = useRouter();
  const [graph, setGraph] = React.useState<WorkflowGraph>(wf.graph);
  const [name, setName] = React.useState(wf.name);
  const [description, setDescription] = React.useState(wf.description ?? '');
  const [triggerConfig, setTriggerConfig] = React.useState(wf.triggerConfig);
  const [allowAutoSend, setAllowAutoSend] = React.useState(wf.allowAutoSend);
  const [perDay, setPerDay] = React.useState(wf.perContactPerDay);
  const [status, setStatus] = React.useState(wf.status);
  const [selectedId, setSelectedId] = React.useState<string | null>('trigger');
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const names = React.useMemo(
    () => ({ templates: Object.fromEntries(options.templates.map((t) => [t.id, t.name])), users: Object.fromEntries(options.users.map((u) => [u.id, u.name])) }),
    [options],
  );
  const details = React.useMemo(() => Object.fromEntries(graph.nodes.map((n) => [n.id, describeNode(n, names)])), [graph.nodes, names]);
  const issueList = React.useMemo(() => validateGraph(graph), [graph]);
  const issues = React.useMemo(() => {
    const m: Record<string, string> = {};
    for (const i of issueList) if (i.nodeId && !m[i.nodeId]) m[i.nodeId] = i.message;
    return m;
  }, [issueList]);
  const selected = graph.nodes.find((n) => n.id === selectedId) ?? null;
  const readOnly = !canEdit || status === 'archived';

  const change = (fn: (g: WorkflowGraph) => WorkflowGraph) => {
    setGraph((g) => fn(g));
    setDirty(true);
  };

  const addStep = (kind: (typeof PALETTE)[number]['kind'], config: Record<string, unknown>) => {
    change((g) => {
      const id = nextId(g, kind);
      const from = g.nodes.find((n) => n.id === selectedId) ?? null;
      const out = from ? freeOutput(g, from) : { ok: false };
      const base = from?.position ?? { x: 0, y: 0 };
      const offsetX = out.label === 'no' || out.label === 'b' ? 140 : out.label === 'yes' || out.label === 'a' ? -140 : 0;
      const node: WorkflowNode = { id, kind, config: { ...config }, position: { x: base.x + offsetX, y: base.y + 130 } };
      const edges = from && out.ok ? [...g.edges, { from: from.id, to: id, ...(out.label ? { label: out.label } : {}) }] : g.edges;
      setSelectedId(id);
      return { nodes: [...g.nodes, node], edges };
    });
  };

  const updateConfig = (id: string, patch: Record<string, unknown>, replace = false) =>
    change((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, config: replace ? patch : { ...n.config, ...patch } } : n)) }));

  const removeNode = (id: string) => {
    if (id === 'trigger' || graph.nodes.find((n) => n.id === id)?.kind === 'trigger') return;
    change((g) => ({ nodes: g.nodes.filter((n) => n.id !== id), edges: g.edges.filter((e) => e.from !== id && e.to !== id) }));
    setSelectedId(null);
  };

  const canvas: FlowCanvasProps = {
    graph,
    details,
    issues,
    selectedId,
    readOnly,
    onSelect: setSelectedId,
    onMove: (id, pos) => {
      setGraph((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, position: { x: Math.round(pos.x), y: Math.round(pos.y) } } : n)) }));
      setDirty(true);
    },
    onConnect: (from, to, label) =>
      change((g) => ({ ...g, edges: [...g.edges.filter((e) => !(e.from === from && (e.label ?? '') === (label ?? ''))), { from, to, ...(label ? { label: label as 'yes' } : {}) }] })),
    onRemoveEdge: (from, to, label) => change((g) => ({ ...g, edges: g.edges.filter((e) => !(e.from === from && e.to === to && (e.label ?? '') === (label ?? ''))) })),
    onRemoveNode: removeNode,
  };

  const save = async (): Promise<boolean> => {
    setBusy(true);
    const r = await saveWorkflow({
      id: wf.id,
      name,
      description: description || undefined,
      graph: graph as never,
      triggerConfig: Object.fromEntries(Object.entries(triggerConfig).filter(([, v]) => v)) as WorkflowDetail['triggerConfig'],
      allowAutoSend,
      perContactPerDay: perDay,
    });
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    setDirty(false);
    toast.success('Saved');
    return true;
  };

  const setLive = async (next: 'active' | 'paused' | 'archived') => {
    if (dirty && !(await save())) return;
    setBusy(true);
    const r = await setWorkflowStatus({ id: wf.id, status: next });
    setBusy(false);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    setStatus(next);
    toast.success(next === 'active' ? 'Automation is on' : next === 'paused' ? 'Paused. Runs in progress wait until you switch it back on.' : 'Archived');
    router.refresh();
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!readOnly) void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <Input aria-label="Automation name" value={name} onChange={(e) => (setName(e.target.value), setDirty(true))} className="h-9 w-72 font-semibold" disabled={readOnly} />
        <Badge variant={STATUS_BADGE[status]} data-testid="wf-status">{STATUS_LABEL[status]}</Badge>
        <span className="text-caption text-fg-muted">{TRIGGER_LABEL[wf.trigger]}</span>
        <div className="ml-auto flex items-center gap-2">
          {issueList.length > 0 && <span className="text-caption text-danger-text" data-testid="wf-issues">{issueList.length === 1 ? issueList[0]!.message : `${issueList.length} things to fix`}</span>}
          {dirty && <span className="text-caption text-fg-muted">Unsaved changes</span>}
          {!readOnly && (
            <>
              <Button variant="secondary" onClick={() => void save()} disabled={busy || !dirty} data-testid="wf-save">Save</Button>
              {status === 'active' ? (
                <Button variant="secondary" onClick={() => void setLive('paused')} disabled={busy} data-testid="wf-pause">Pause</Button>
              ) : (
                <Button onClick={() => void setLive('active')} disabled={busy || issueList.length > 0} data-testid="wf-activate">Switch on</Button>
              )}
              <Button variant="ghost" onClick={() => void setLive('archived')} disabled={busy}>Archive</Button>
            </>
          )}
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[13rem_1fr_22rem]">
        <aside className="flex flex-col gap-4 border-b border-border p-3 lg:border-b-0 lg:border-r">
          {!readOnly && (
            <div>
              <h2 className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">Add a step</h2>
              <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                {PALETTE.map((p) => (
                  <Button key={p.kind} variant="secondary" size="sm" className="justify-start" onClick={() => addStep(p.kind, p.config)} data-testid={`add-${p.kind}`}>
                    + {p.label}
                  </Button>
                ))}
              </div>
              <p className="mt-2 text-caption text-fg-muted">New steps link after the selected one. Drag between dots to link by hand.</p>
            </div>
          )}
          <div>
            <h2 className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">Steps</h2>
            <ol className="flex flex-col gap-1" data-testid="wf-step-list">
              {graph.nodes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(n.id)}
                    className={cn('w-full rounded-xs px-2 py-1 text-left text-ui-sm hover:bg-neutral-50 dark:hover:bg-surface-raised', selectedId === n.id && 'bg-brand-50 font-medium dark:bg-brand-800', issues[n.id] && 'text-danger-text')}
                  >
                    {details[n.id]}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </aside>
        <div className="h-[28rem] min-h-0 bg-neutral-50 lg:h-auto dark:bg-surface-raised" data-testid="wf-canvas">
          <FlowCanvas {...canvas} />
        </div>
        <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto border-t border-border p-4 lg:border-l lg:border-t-0">
          {selected ? (
            <StepSettings
              key={selected.id}
              node={selected}
              wf={wf}
              options={options}
              readOnly={readOnly}
              onChange={(patch, replace) => updateConfig(selected.id, patch, replace)}
              onRemove={() => removeNode(selected.id)}
              triggerConfig={triggerConfig}
              setTriggerConfig={(c) => (setTriggerConfig(c), setDirty(true))}
              allowAutoSend={allowAutoSend}
              setAllowAutoSend={(v) => (setAllowAutoSend(v), setDirty(true))}
              perDay={perDay}
              setPerDay={(v) => (setPerDay(v), setDirty(true))}
              description={description}
              setDescription={(v) => (setDescription(v), setDirty(true))}
            />
          ) : (
            <p className="text-ui-sm text-fg-muted">Select a step to change it.</p>
          )}
          <RunPanel workflowId={wf.id} canRun={canEdit && status !== 'archived' && issueList.length === 0 && !dirty} segments={options.segments} initialRuns={initialRuns} />
        </aside>
      </div>
    </div>
  );
}

interface StepProps {
  node: WorkflowNode;
  wf: WorkflowDetail;
  options: EditorOptions;
  readOnly: boolean;
  onChange: (patch: Record<string, unknown>, replace?: boolean) => void;
  onRemove: () => void;
  triggerConfig: WorkflowDetail['triggerConfig'];
  setTriggerConfig: (c: WorkflowDetail['triggerConfig']) => void;
  allowAutoSend: boolean;
  setAllowAutoSend: (v: boolean) => void;
  perDay: number;
  setPerDay: (v: number) => void;
  description: string;
  setDescription: (v: string) => void;
}

function StepSettings(p: StepProps) {
  const c = p.node.config as Record<string, unknown>;
  const str = (k: string) => (c[k] === undefined || c[k] === null ? '' : String(c[k]));
  const dis = p.readOnly;
  return (
    <section className="flex flex-col gap-3" data-testid="step-settings" aria-label="Step settings">
      <h2 className="text-ui font-semibold">{p.node.kind === 'trigger' ? 'Trigger and settings' : describeNode(p.node)}</h2>
      {p.node.kind === 'trigger' && (
        <>
          <p className="text-ui-sm">{TRIGGER_LABEL[p.wf.trigger]}</p>
          {p.wf.trigger === 'stage_changed' && (
            <Field id="tc-stage" label="Only when the lead moves to">
              <NativeSelect id="tc-stage" disabled={dis} value={p.triggerConfig.stageId ?? ''} onChange={(e) => p.setTriggerConfig({ ...p.triggerConfig, stageId: e.target.value || undefined })}>
                <option value="">Any stage</option>
                {p.options.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field id="tc-seg" label="Only for leads in segment" hint="Leave empty for every lead">
            <NativeSelect id="tc-seg" disabled={dis} value={p.triggerConfig.segmentId ?? ''} onChange={(e) => p.setTriggerConfig({ ...p.triggerConfig, segmentId: e.target.value || undefined })}>
              <option value="">Every lead</option>
              {p.options.segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
          </Field>
          <label className="flex items-start gap-2 text-ui-sm">
            <input type="checkbox" className="mt-0.5 size-4" disabled={dis} checked={p.allowAutoSend} onChange={(e) => p.setAllowAutoSend(e.target.checked)} data-testid="wf-autosend" />
            <span>Send messages automatically. When off, each message becomes a task for the lead owner to send.</span>
          </label>
          <Field id="tc-perday" label="Starts per lead per day">
            <Input id="tc-perday" type="number" min={1} max={10} disabled={dis} value={p.perDay} onChange={(e) => p.setPerDay(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} />
          </Field>
          <Field id="tc-desc" label="Note for your team">
            <Input id="tc-desc" disabled={dis} value={p.description} onChange={(e) => p.setDescription(e.target.value)} placeholder="What this automation is for" />
          </Field>
        </>
      )}
      {p.node.kind === 'wait' && (
        <div className="flex gap-2">
          <Field id="w-amount" label="Wait for" className="flex-1">
            <Input id="w-amount" type="number" min={1} disabled={dis} value={str('amount')} onChange={(e) => p.onChange({ amount: Number(e.target.value) })} />
          </Field>
          <Field id="w-unit" label="Unit" className="flex-1">
            <NativeSelect id="w-unit" disabled={dis} value={str('unit') || 'hours'} onChange={(e) => p.onChange({ unit: e.target.value })}>
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </NativeSelect>
          </Field>
        </div>
      )}
      {p.node.kind === 'condition' && <ConditionSettings c={c} dis={dis} onChange={p.onChange} />}
      {p.node.kind === 'branch' && (
        <Field id="b-pct" label="Share that goes down side A (%)">
          <Input id="b-pct" type="number" min={0} max={100} disabled={dis} value={str('percentA')} onChange={(e) => p.onChange({ percentA: Number(e.target.value) })} />
        </Field>
      )}
      {p.node.kind === 'action' && <ActionSettings c={c} dis={dis} options={p.options} onChange={p.onChange} />}
      {p.node.kind !== 'trigger' && !dis && (
        <Button variant="ghost" size="sm" className="self-start text-danger-text" onClick={p.onRemove} data-testid="remove-step">Remove step</Button>
      )}
    </section>
  );
}

function ConditionSettings({ c, dis, onChange }: { c: Record<string, unknown>; dis: boolean; onChange: StepProps['onChange'] }) {
  const field = (c.field as ConditionField) ?? 'lead.status';
  const def = CONDITION_FIELDS[field];
  const ops: ConditionOp[] = def.kind === 'boolean' ? ['is_true', 'is_false'] : def.kind === 'number' ? ['gt', 'lt', 'eq'] : ['eq', 'neq'];
  return (
    <>
      <Field id="c-field" label="Check">
        <NativeSelect
          id="c-field"
          disabled={dis}
          value={field}
          onChange={(e) => {
            const f = e.target.value as ConditionField;
            const k = CONDITION_FIELDS[f].kind;
            const opts = 'options' in CONDITION_FIELDS[f] ? (CONDITION_FIELDS[f] as { options: readonly string[] }).options : null;
            onChange({ field: f, op: k === 'boolean' ? 'is_true' : k === 'number' ? 'gt' : 'eq', value: opts ? opts[0] : k === 'number' ? 0 : undefined }, true);
          }}
        >
          {(Object.keys(CONDITION_FIELDS) as ConditionField[]).map((f) => <option key={f} value={f}>{CONDITION_FIELDS[f].label}</option>)}
        </NativeSelect>
      </Field>
      <Field id="c-op" label="Rule">
        <NativeSelect id="c-op" disabled={dis} value={String(c.op ?? ops[0])} onChange={(e) => onChange({ op: e.target.value })}>
          {ops.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
        </NativeSelect>
      </Field>
      {def.kind === 'enum' && (
        <Field id="c-val" label="Value">
          <NativeSelect id="c-val" disabled={dis} value={String(c.value ?? '')} onChange={(e) => onChange({ value: e.target.value })}>
            {def.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </NativeSelect>
        </Field>
      )}
      {def.kind === 'number' && (
        <Field id="c-val" label="Value">
          <Input id="c-val" type="number" disabled={dis} value={String(c.value ?? 0)} onChange={(e) => onChange({ value: Number(e.target.value) })} />
        </Field>
      )}
      <p className="text-caption text-fg-muted">Link the Yes and No dots to the next steps. An unlinked side ends the run.</p>
    </>
  );
}

function ActionSettings({ c, dis, options, onChange }: { c: Record<string, unknown>; dis: boolean; options: EditorOptions; onChange: StepProps['onChange'] }) {
  const type = (c.type as ActionType) ?? 'send_template';
  const defaults: Record<ActionType, Record<string, unknown>> = {
    send_template: { type: 'send_template', channel: 'whatsapp', templateId: '' },
    create_task: { type: 'create_task', title: 'Call back', taskType: 'callback', dueInHours: 4, assignTo: 'owner' },
    assign: { type: 'assign', userId: '' },
    update_field: { type: 'update_field', field: 'temperature', value: 'hot' },
    webhook: { type: 'webhook', url: 'https://' },
  };
  const channel = String(c.channel ?? 'whatsapp');
  return (
    <>
      <Field id="a-type" label="Do this">
        <NativeSelect id="a-type" disabled={dis} value={type} onChange={(e) => onChange(defaults[e.target.value as ActionType], true)}>
          {ACTION_TYPES.map((t) => <option key={t} value={t}>{ACTION_LABEL[t]}</option>)}
        </NativeSelect>
      </Field>
      {type === 'send_template' && (
        <>
          <Field id="a-channel" label="Channel">
            <NativeSelect id="a-channel" disabled={dis} value={channel} onChange={(e) => onChange({ channel: e.target.value, templateId: '' })}>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
            </NativeSelect>
          </Field>
          <Field id="a-template" label="Approved template" hint="Consent, DND and opt-outs are checked before every send">
            <NativeSelect id="a-template" disabled={dis} value={String(c.templateId ?? '')} onChange={(e) => onChange({ templateId: e.target.value })}>
              <option value="">Pick a template</option>
              {options.templates.filter((t) => t.channel === channel).map((t) => <option key={t.id} value={t.id}>{t.name}{t.category === 'marketing' ? ' (marketing)' : ''}</option>)}
            </NativeSelect>
          </Field>
        </>
      )}
      {type === 'create_task' && (
        <>
          <Field id="a-title" label="Task title">
            <Input id="a-title" disabled={dis} value={String(c.title ?? '')} onChange={(e) => onChange({ title: e.target.value })} />
          </Field>
          <Field id="a-ttype" label="Type">
            <NativeSelect id="a-ttype" disabled={dis} value={String(c.taskType ?? 'follow_up')} onChange={(e) => onChange({ taskType: e.target.value })}>
              <option value="callback">Call back</option>
              <option value="follow_up">Follow up</option>
              <option value="meeting">Meeting</option>
              <option value="site_visit">Site visit</option>
              <option value="document">Document</option>
              <option value="custom">Other</option>
            </NativeSelect>
          </Field>
          <Field id="a-due" label="Due in (hours)">
            <Input id="a-due" type="number" min={0} disabled={dis} value={String(c.dueInHours ?? 0)} onChange={(e) => onChange({ dueInHours: Number(e.target.value) })} />
          </Field>
          <Field id="a-assign" label="For">
            <NativeSelect id="a-assign" disabled={dis} value={String(c.assignTo ?? 'owner')} onChange={(e) => onChange({ assignTo: e.target.value })}>
              <option value="owner">The lead owner</option>
              {options.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NativeSelect>
          </Field>
        </>
      )}
      {type === 'assign' && (
        <Field id="a-user" label="Assign to">
          <NativeSelect id="a-user" disabled={dis} value={String(c.userId ?? '')} onChange={(e) => onChange({ userId: e.target.value })}>
            <option value="">Pick a person</option>
            {options.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </NativeSelect>
        </Field>
      )}
      {type === 'update_field' && (
        <>
          <Field id="a-field" label="Field">
            <NativeSelect id="a-field" disabled={dis} value={String(c.field ?? 'temperature')} onChange={(e) => onChange({ field: e.target.value, value: UPDATE_FIELDS[e.target.value as UpdateField].options[0] })}>
              {(Object.keys(UPDATE_FIELDS) as UpdateField[]).map((f) => <option key={f} value={f}>{UPDATE_FIELDS[f].label}</option>)}
            </NativeSelect>
          </Field>
          <Field id="a-value" label="New value">
            <NativeSelect id="a-value" disabled={dis} value={String(c.value ?? '')} onChange={(e) => onChange({ value: e.target.value })}>
              {UPDATE_FIELDS[(c.field as UpdateField) ?? 'temperature'].options.map((o) => <option key={o} value={o}>{o}</option>)}
            </NativeSelect>
          </Field>
        </>
      )}
      {type === 'webhook' && (
        <Field id="a-url" label="URL" hint="Test mode: the call is recorded in the run history and nothing is sent">
          <Input id="a-url" disabled={dis} value={String(c.url ?? '')} onChange={(e) => onChange({ url: e.target.value })} />
        </Field>
      )}
    </>
  );
}
