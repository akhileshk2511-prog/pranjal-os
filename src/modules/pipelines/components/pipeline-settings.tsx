'use client';
// Settings > Pipelines: pipeline and stage editor (drag to reorder), lost reasons and revival rules.
// Saves go through savePipeline / saveLostReasons (action() with audit).
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { NativeSelect } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import { cn } from '@/lib/utils';
import { saveLostReasons, savePipeline } from '../actions';
import { REQUIRED_FIELD_KEYS, REQUIRED_FIELDS, type RequiredFieldKey } from '../fields';
import { stageColor } from '../service';
import type { LostReasonDTO, PipelineDTO } from '../types';

type DealType = PipelineDTO['dealType'];
const DEAL_TYPES: { value: DealType; label: string }[] = [
  { value: 'rental', label: 'Rental' },
  { value: 'resale', label: 'Resale' },
  { value: 'new_project', label: 'New project' },
  { value: 'commercial_lease', label: 'Commercial lease' },
  { value: 'commercial_sale', label: 'Commercial sale' },
];

interface StageDraft {
  uid: string;
  id?: string;
  key?: string;
  name: string;
  category: 'open' | 'won' | 'lost';
  probability: number;
  color: string;
  requiredFields: RequiredFieldKey[];
  slaMinutes: number | null;
  isActive: boolean;
}
interface PipelineDraft {
  id?: string;
  name: string;
  dealType: DealType;
  reopenOnEnquiry: boolean;
  dormantAfterDays: number | null;
  stages: StageDraft[];
}
interface ReasonDraft { uid: string; id?: string; name: string; dealTypes: DealType[]; isActive: boolean }

let seq = 0;
const uid = () => `n${++seq}`;

function toDraft(p: PipelineDTO): PipelineDraft {
  return {
    id: p.id,
    name: p.name,
    dealType: p.dealType,
    reopenOnEnquiry: p.revivalRules.reopenOnEnquiry ?? true,
    dormantAfterDays: p.revivalRules.dormantAfterDays ?? null,
    stages: p.stages.map((s) => ({
      uid: s.id, id: s.id, key: s.key, name: s.name, category: s.category, probability: s.probability,
      color: stageColor(s.color), requiredFields: s.requiredFields, slaMinutes: s.slaMinutes, isActive: s.isActive,
    })),
  };
}

const NEW_PIPELINE = (): PipelineDraft => ({
  name: 'New pipeline',
  dealType: 'rental',
  reopenOnEnquiry: true,
  dormantAfterDays: 60,
  stages: [
    { uid: uid(), name: 'New', category: 'open', probability: 10, color: '#64748b', requiredFields: [], slaMinutes: 15, isActive: true },
    { uid: uid(), name: 'Won', category: 'won', probability: 100, color: '#16a34a', requiredFields: [], slaMinutes: null, isActive: true },
    { uid: uid(), name: 'Lost', category: 'lost', probability: 0, color: '#dc2626', requiredFields: [], slaMinutes: null, isActive: true },
  ],
});

export function PipelineSettings({ pipelines, lostReasons, canEdit }: { pipelines: PipelineDTO[]; lostReasons: LostReasonDTO[]; canEdit: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<string | 'new'>(pipelines[0]?.id ?? 'new');
  const source = pipelines.find((p) => p.id === selected);
  const [draft, setDraft] = React.useState<PipelineDraft>(() => (source ? toDraft(source) : NEW_PIPELINE()));
  const [seen, setSeen] = React.useState({ pipelines, selected });
  if (seen.pipelines !== pipelines || seen.selected !== selected) {
    setSeen({ pipelines, selected });
    const s = pipelines.find((p) => p.id === selected);
    setDraft(s ? toDraft(s) : NEW_PIPELINE());
  }
  const [errors, setErrors] = React.useState<string[]>([]);
  const [pending, startTransition] = React.useTransition();

  const dndId = React.useId();
  const patchStage = (u: string, p: Partial<StageDraft>) => setDraft((d) => ({ ...d, stages: d.stages.map((s) => (s.uid === u ? { ...s, ...p } : s)) }));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setDraft((d) => {
      const from = d.stages.findIndex((s) => s.uid === e.active.id);
      const to = d.stages.findIndex((s) => s.uid === e.over!.id);
      return { ...d, stages: arrayMove(d.stages, from, to) };
    });
  };

  const save = () => {
    startTransition(async () => {
      const res = await savePipeline({
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name,
        dealType: draft.dealType,
        revivalRules: { reopenOnEnquiry: draft.reopenOnEnquiry, dormantAfterDays: draft.dormantAfterDays },
        stages: draft.stages.map((s) => ({
          ...(s.id ? { id: s.id } : {}),
          name: s.name,
          category: s.category,
          probability: s.probability,
          color: s.color,
          requiredFields: s.requiredFields,
          slaMinutes: s.slaMinutes,
          isActive: s.isActive,
        })),
      });
      if (!res.ok) {
        setErrors([res.error, ...Object.values(res.fieldErrors ?? {}).flat()].filter((x, i, a) => a.indexOf(x) === i));
        toast.error(res.error);
        return;
      }
      setErrors([]);
      toast.success(`${draft.name} saved`);
      setSelected(res.data.id);
      router.refresh();
    });
  };

  return (
    <>
      <BackToSettings />
      <PageHeader title="Pipelines and stages" description="Stages, win chances, what each stage needs before a lead can enter it, and lost reasons." />
      <SettingsBody className="flex flex-col gap-6">
        {!canEdit ? <ReadOnlyNote /> : null}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Pipelines">
          {pipelines.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={selected === p.id} onClick={() => setSelected(p.id)}
              className={cn('rounded-full border border-border px-3 py-1 text-ui', selected === p.id ? 'border-brand-500 bg-brand-50 font-medium dark:bg-surface-raised' : 'text-fg-muted')}>
              {p.name}
            </button>
          ))}
          {canEdit ? (
            <Button variant="ghost" size="sm" onClick={() => setSelected('new')}><Plus aria-hidden /> Add pipeline</Button>
          ) : null}
        </div>

        <section className="rounded-md border border-border bg-surface p-4" data-testid="pipeline-editor">
          <div className="grid gap-3 md:grid-cols-[1fr_12rem_auto]">
            <label className="flex flex-col gap-1 text-caption text-fg-muted">
              Pipeline name
              <Input value={draft.name} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-caption text-fg-muted">
              Deal type
              <NativeSelect value={draft.dealType} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, dealType: e.target.value as DealType })}>
                {DEAL_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </NativeSelect>
            </label>
          </div>

          <h3 className="mt-5 mb-2 text-ui font-semibold">Stages</h3>
          <p className="mb-2 text-caption text-fg-muted">Drag to reorder. Keep one Won and one Lost stage. A stage that still has leads can be switched off but not removed.</p>
          <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={draft.stages.map((s) => s.uid)} strategy={verticalListSortingStrategy}>
              <ol className="flex flex-col gap-2" data-testid="stage-list">
                {draft.stages.map((s) => (
                  <StageRow key={s.uid} stage={s} canEdit={canEdit} onChange={(p) => patchStage(s.uid, p)}
                    onRemove={() => setDraft((d) => ({ ...d, stages: d.stages.filter((x) => x.uid !== s.uid) }))} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          {canEdit ? (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => {
              setDraft((d) => {
                const firstClosed = d.stages.findIndex((x) => x.category !== 'open');
                const at = firstClosed < 0 ? d.stages.length : firstClosed;
                const st: StageDraft = { uid: uid(), name: 'New stage', category: 'open', probability: 50, color: '#0ea5e9', requiredFields: [], slaMinutes: null, isActive: true };
                return { ...d, stages: [...d.stages.slice(0, at), st, ...d.stages.slice(at)] };
              });
            }}><Plus aria-hidden /> Add stage</Button>
          ) : null}

          <h3 className="mt-5 mb-2 text-ui font-semibold">Revival rules</h3>
          <div className="flex flex-wrap items-center gap-6 text-ui">
            <label className="flex items-center gap-2">
              <Switch checked={draft.reopenOnEnquiry} disabled={!canEdit} onCheckedChange={(v) => setDraft({ ...draft, reopenOnEnquiry: v })} />
              Reopen a lost lead when the same person enquires again
            </label>
            <label className="flex items-center gap-2">
              Mark dormant after
              <Input type="number" min={0} max={365} className="h-8 w-20" disabled={!canEdit} value={draft.dormantAfterDays ?? ''}
                onChange={(e) => setDraft({ ...draft, dormantAfterDays: e.target.value ? Number(e.target.value) : null })} />
              days without activity
            </label>
          </div>

          {errors.length ? (
            <ul className="mt-4 list-disc rounded-sm bg-danger/10 px-6 py-2 text-caption text-danger-text" role="alert">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          ) : null}
          {canEdit ? (
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDraft(source ? toDraft(source) : NEW_PIPELINE())} disabled={pending}>Reset</Button>
              <Button onClick={save} disabled={pending} data-testid="save-pipeline">{pending ? 'Saving' : 'Save pipeline'}</Button>
            </div>
          ) : null}
        </section>

        <LostReasons initial={lostReasons} canEdit={canEdit} />
      </SettingsBody>
    </>
  );
}

function StageRow({ stage, canEdit, onChange, onRemove }: { stage: StageDraft; canEdit: boolean; onChange: (p: Partial<StageDraft>) => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stage.uid, disabled: !canEdit });
  const [open, setOpen] = React.useState(false);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('rounded-md border border-border bg-neutral-50 p-2 dark:bg-surface-raised', isDragging && 'z-10 shadow-lg', !stage.isActive && 'opacity-60')}
      data-testid="stage-row">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="cursor-grab touch-none text-fg-muted" aria-label={`Reorder ${stage.name}`} {...attributes} {...listeners}><GripVertical className="size-4" /></button>
        <input type="color" aria-label="Colour" value={stage.color} disabled={!canEdit} onChange={(e) => onChange({ color: e.target.value })} className="size-7 cursor-pointer rounded-sm border border-border bg-transparent p-0.5" />
        <Input aria-label="Stage name" className="h-8 w-44" value={stage.name} disabled={!canEdit} onChange={(e) => onChange({ name: e.target.value })} />
        <NativeSelect aria-label="Type" className="h-8 w-24" value={stage.category} disabled={!canEdit}
          onChange={(e) => { const c = e.target.value as StageDraft['category']; onChange({ category: c, ...(c === 'won' ? { probability: 100 } : c === 'lost' ? { probability: 0 } : {}) }); }}>
          <option value="open">Open</option>
          <option value="won">Won</option>
          <option value="lost">Lost</option>
        </NativeSelect>
        <label className="flex items-center gap-1 text-caption text-fg-muted">
          <Input aria-label="Win chance" type="number" min={0} max={100} className="h-8 w-16" value={stage.probability} disabled={!canEdit}
            onChange={(e) => onChange({ probability: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />%
        </label>
        <label className="flex items-center gap-1 text-caption text-fg-muted">
          SLA
          <Input aria-label="SLA minutes" type="number" min={1} className="h-8 w-16" value={stage.slaMinutes ?? ''} disabled={!canEdit}
            onChange={(e) => onChange({ slaMinutes: e.target.value ? Number(e.target.value) : null })} /> min
        </label>
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex flex-wrap items-center gap-1 text-caption text-fg-muted hover:text-fg">
          {stage.requiredFields.length ? stage.requiredFields.map((k) => <Badge key={k} variant="brand">{REQUIRED_FIELDS[k].label}</Badge>) : 'No required fields'}
        </button>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-caption text-fg-muted">
            <Switch checked={stage.isActive} disabled={!canEdit} onCheckedChange={(v) => onChange({ isActive: v })} aria-label="Active" /> Active
          </label>
          {canEdit ? <Button variant="ghost" size="icon-sm" aria-label={`Remove ${stage.name}`} onClick={onRemove}><Trash2 /></Button> : null}
        </div>
      </div>
      {open ? (
        <fieldset className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2" disabled={!canEdit}>
          <legend className="sr-only">Required before entering {stage.name}</legend>
          {REQUIRED_FIELD_KEYS.map((k) => {
            const on = stage.requiredFields.includes(k);
            return (
              <button key={k} type="button" aria-pressed={on}
                onClick={() => onChange({ requiredFields: on ? stage.requiredFields.filter((x) => x !== k) : [...stage.requiredFields, k] })}
                className={cn('rounded-full border border-border px-2.5 py-0.5 text-caption', on ? 'border-brand-500 bg-brand-50 text-fg dark:bg-surface' : 'text-fg-muted')}>
                {REQUIRED_FIELDS[k].label}
              </button>
            );
          })}
        </fieldset>
      ) : null}
    </li>
  );
}

function LostReasons({ initial, canEdit }: { initial: LostReasonDTO[]; canEdit: boolean }) {
  const router = useRouter();
  const toDrafts = (r: LostReasonDTO[]): ReasonDraft[] => r.map((x) => ({ uid: x.id, id: x.id, name: x.name, dealTypes: x.dealTypes as DealType[], isActive: x.isActive }));
  const [rows, setRows] = React.useState(() => toDrafts(initial));
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRows(toDrafts(initial));
  }
  const [pending, startTransition] = React.useTransition();
  const dndId = React.useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const patch = (u: string, p: Partial<ReasonDraft>) => setRows((r) => r.map((x) => (x.uid === u ? { ...x, ...p } : x)));

  const save = () => startTransition(async () => {
    const res = await saveLostReasons({
      reasons: rows.filter((r) => r.name.trim()).map((r) => ({ ...(r.id ? { id: r.id } : {}), name: r.name, dealTypes: r.dealTypes, isActive: r.isActive })),
    });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success('Lost reasons saved');
    router.refresh();
  });

  return (
    <section className="rounded-md border border-border bg-surface p-4" data-testid="lost-reasons-editor">
      <h3 className="text-ui font-semibold">Lost reasons</h3>
      <p className="mb-3 text-caption text-fg-muted">Shown when someone moves a lead to Lost. Limit a reason to some deal types, or leave all off to show it everywhere. Switched off reasons stay on old leads.</p>
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => {
        if (!e.over || e.active.id === e.over.id) return;
        setRows((r) => arrayMove(r, r.findIndex((x) => x.uid === e.active.id), r.findIndex((x) => x.uid === e.over!.id)));
      }}>
        <SortableContext items={rows.map((r) => r.uid)} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-1.5">
            {rows.map((r) => <ReasonRow key={r.uid} row={r} canEdit={canEdit} onChange={(p) => patch(r.uid, p)} />)}
          </ol>
        </SortableContext>
      </DndContext>
      {canEdit ? (
        <div className="mt-3 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setRows((r) => [...r, { uid: uid(), name: '', dealTypes: [], isActive: true }])}><Plus aria-hidden /> Add reason</Button>
          <Button onClick={save} disabled={pending}>{pending ? 'Saving' : 'Save lost reasons'}</Button>
        </div>
      ) : null}
    </section>
  );
}

function ReasonRow({ row, canEdit, onChange }: { row: ReasonDraft; canEdit: boolean; onChange: (p: Partial<ReasonDraft>) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: row.uid, disabled: !canEdit });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('flex flex-wrap items-center gap-2 rounded-sm border border-border px-2 py-1.5', !row.isActive && 'opacity-60')}>
      <button type="button" className="cursor-grab touch-none text-fg-muted" aria-label={`Reorder ${row.name}`} {...attributes} {...listeners}><GripVertical className="size-4" /></button>
      <Input aria-label="Reason" className="h-8 w-64" value={row.name} disabled={!canEdit} placeholder="Reason" onChange={(e) => onChange({ name: e.target.value })} />
      <div className="flex flex-wrap gap-1">
        {DEAL_TYPES.map((d) => {
          const on = row.dealTypes.includes(d.value);
          return (
            <button key={d.value} type="button" disabled={!canEdit} aria-pressed={on}
              onClick={() => onChange({ dealTypes: on ? row.dealTypes.filter((x) => x !== d.value) : [...row.dealTypes, d.value] })}
              className={cn('rounded-full border border-border px-2 py-0.5 text-caption', on ? 'border-brand-500 bg-brand-50 text-fg dark:bg-surface-raised' : 'text-fg-muted')}>
              {d.label}
            </button>
          );
        })}
      </div>
      <label className="ml-auto flex items-center gap-1.5 text-caption text-fg-muted">
        <Switch checked={row.isActive} disabled={!canEdit} onCheckedChange={(v) => onChange({ isActive: v })} aria-label="Active" /> Active
      </label>
    </li>
  );
}
