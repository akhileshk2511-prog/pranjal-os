'use client';
// Reusable create/edit task dialog. Used by /app/tasks, the lead record Tasks tab (C2) and quick actions.
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { saveTask } from '../actions';
import { defaultTitle, duePresets, TASK_TYPE_LABEL, TASK_TYPES, type TaskType } from '../service';

export interface TaskDialogValue {
  id?: string;
  type?: TaskType;
  title?: string;
  description?: string | null;
  assigneeId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  listingId?: string | null;
  dueAt?: string | null;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  recurrenceRule?: string | null;
  remindBeforeMinutes?: number | null;
}

const REPEAT = [
  { v: '', label: 'Does not repeat' },
  { v: 'FREQ=DAILY', label: 'Every day' },
  { v: 'FREQ=WEEKLY', label: 'Every week' },
  { v: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', label: 'Every working day (Mon to Sat)' },
  { v: 'FREQ=MONTHLY', label: 'Every month' },
];
const REMIND = [
  { v: '', label: 'No reminder' },
  { v: '0', label: 'At due time' },
  { v: '10', label: '10 minutes before' },
  { v: '30', label: '30 minutes before' },
  { v: '60', label: '1 hour before' },
  { v: '1440', label: '1 day before' },
];

/** ISO instant to a datetime-local value in IST. */
export function toIstLocal(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

export function TaskDialog({
  open,
  onOpenChange,
  value,
  assignees,
  contactName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value?: TaskDialogValue;
  assignees?: { id: string; name: string }[];
  /** Used for the default title, e.g. "Call back Rohan". */
  contactName?: string | null;
  onSaved?: (id: string) => void;
}) {
  const init = React.useCallback(
    () => ({
      type: value?.type ?? ('callback' as TaskType),
      title: value?.title ?? defaultTitle(value?.type ?? 'callback', contactName),
      titleTouched: !!value?.title,
      description: value?.description ?? '',
      assigneeId: value?.assigneeId ?? '',
      due: value?.dueAt ? toIstLocal(value.dueAt) : '',
      priority: value?.priority ?? 'normal',
      repeat: value?.recurrenceRule ?? '',
      remind: value?.remindBeforeMinutes != null ? String(value.remindBeforeMinutes) : '10',
    }),
    [value, contactName],
  );
  const [f, setF] = React.useState(init);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();
  const [presets, setPresets] = React.useState<ReturnType<typeof duePresets>>([]);
  // Reset each time the dialog opens; presets read the clock, so they are computed after render.
  React.useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      setF(init());
      setErrors({});
      setPresets(duePresets(new Date()));
    }, 0);
    return () => clearTimeout(id);
  }, [open, init]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveTask({
        id: value?.id,
        type: f.type,
        title: f.title,
        description: f.description || null,
        assigneeId: f.assigneeId || null,
        leadId: value?.leadId ?? null,
        contactId: value?.contactId ?? null,
        listingId: value?.listingId ?? null,
        dueAt: f.due ? `${f.due}:00+05:30` : null,
        priority: f.priority,
        recurrenceRule: f.repeat || null,
        remindBeforeMinutes: f.remind === '' || !f.due ? null : Number(f.remind),
      });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(value?.id ? 'Task updated' : 'Task added');
      onOpenChange(false);
      onSaved?.(res.data.id);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{value?.id ? 'Edit task' : 'New task'}</DialogTitle>
          <DialogDescription>Due times are in IST.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" data-testid="task-dialog">
          <div className="grid grid-cols-2 gap-3">
            <Field id="task-type" label="Type">
              <NativeSelect
                id="task-type"
                value={f.type}
                onChange={(e) => {
                  const type = e.target.value as TaskType;
                  setF({ ...f, type, title: f.titleTouched ? f.title : defaultTitle(type, contactName) });
                }}
              >
                {TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TASK_TYPE_LABEL[t]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="task-priority" label="Priority">
              <NativeSelect id="task-priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as typeof f.priority })}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </NativeSelect>
            </Field>
          </div>
          <Field id="task-title" label="Title" error={errors.title}>
            <Input id="task-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value, titleTouched: true })} />
          </Field>
          <Field id="task-due" label="Due" error={errors.dueAt}>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1">
                {presets.map((p) => (
                  <Button key={p.key} type="button" size="sm" variant={f.due === toIstLocal(p.at) ? 'subtle' : 'secondary'} onClick={() => setF({ ...f, due: toIstLocal(p.at) })}>
                    {p.label}
                  </Button>
                ))}
              </div>
              <Input id="task-due" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="task-remind" label="Reminder">
              <NativeSelect id="task-remind" value={f.remind} onChange={(e) => setF({ ...f, remind: e.target.value })} disabled={!f.due}>
                {REMIND.map((r) => (
                  <option key={r.v} value={r.v}>
                    {r.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="task-repeat" label="Repeat" error={errors.recurrenceRule}>
              <NativeSelect id="task-repeat" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })}>
                {REPEAT.map((r) => (
                  <option key={r.v} value={r.v}>
                    {r.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {assignees && assignees.length > 1 ? (
            <Field id="task-assignee" label="Assign to">
              <NativeSelect id="task-assignee" value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}>
                <option value="">Me</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          <Field id="task-notes" label="Notes">
            <Textarea id="task-notes" rows={3} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {value?.id ? 'Save' : 'Add task'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
