'use client';
// New automation: a name and what starts it. Opens the canvas with the trigger in place.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { createWorkflow } from '../actions';
import { TRIGGERS, TRIGGER_LABEL, type WorkflowTrigger } from '../graph';

/** Triggers that something in the app emits today or that run by hand. */
const OFFERED: WorkflowTrigger[] = ['lead_created', 'stage_changed', 'visit_scheduled', 'visit_completed', 'visit_missed', 'deal_won', 'lease_expiring', 'form_submitted', 'manual'];

export function NewWorkflowDialog() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [trigger, setTrigger] = React.useState<WorkflowTrigger>('lead_created');
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await createWorkflow({ name, trigger });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      toast.error(r.error);
      return;
    }
    setOpen(false);
    router.push(`/app/automations/${r.data.id}`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="new-automation">New automation</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New automation</DialogTitle>
          <DialogDescription>Pick what starts it. You build the steps on the canvas next.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field id="wf-name" label="Name" error={errors.name}>
            <Input id="wf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Welcome new buyers" autoFocus />
          </Field>
          <Field id="wf-trigger" label="Starts when">
            <NativeSelect id="wf-trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as WorkflowTrigger)}>
              {TRIGGERS.filter((t) => OFFERED.includes(t)).map((t) => (
                <option key={t} value={t}>{TRIGGER_LABEL[t]}</option>
              ))}
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={busy}>{busy ? 'Creating...' : 'Create and open'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
