'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { createInspection } from '../actions';
import { KIND_LABEL, type InspectionKind } from '../service';
import { Field, fieldCls, PropertyPicker, type PropertyChoice } from './bits';

export function NewInspection({ properties, inspectors, me, defaultOpen = false }: { properties: PropertyChoice[]; inspectors: { id: string; name: string }[]; me: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(defaultOpen);
  const [propertyId, setPropertyId] = React.useState('');
  const [kind, setKind] = React.useState<InspectionKind>('move_in');
  const [when, setWhen] = React.useState('');
  const [inspector, setInspector] = React.useState(me);
  const [pending, start] = React.useTransition();
  const prop = properties.find((p) => p.id === propertyId);

  const submit = () =>
    start(async () => {
      if (!propertyId) {
        toast.error('Pick a property');
        return;
      }
      const res = await createInspection({
        propertyId,
        leaseId: prop?.leaseId ?? null,
        kind,
        scheduledAt: when ? new Date(when).toISOString() : null,
        inspectorUserId: inspector || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setOpen(false);
      router.push(`/app/inspections/${res.data.id}`);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="new-inspection">New inspection</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New inspection</DialogTitle>
          <DialogDescription>Rooms come from the flat size. A move-out starts from the move-in list so the two compare item by item.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Property" htmlFor="ins-property">
            <PropertyPicker id="ins-property" options={properties} value={propertyId} onChange={setPropertyId} />
          </Field>
          {prop ? <p className="text-ui-sm text-fg-muted">{prop.leaseCode ? `Linked to lease ${prop.leaseCode}` : 'No lease on this property yet. The inspection stands on its own.'}</p> : null}
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-ui-sm font-medium">Type</legend>
            {(['move_in', 'move_out', 'periodic'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5 rounded-sm border border-border px-3 py-1.5 text-ui has-checked:border-primary has-checked:bg-brand-50">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                {KIND_LABEL[k]}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="When (optional)" htmlFor="ins-when">
              <input id="ins-when" type="datetime-local" className={fieldCls} value={when} onChange={(e) => setWhen(e.target.value)} />
            </Field>
            <Field label="Inspector" htmlFor="ins-inspector">
              <select id="ins-inspector" className={fieldCls} value={inspector} onChange={(e) => setInspector(e.target.value)}>
                {inspectors.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending} data-testid="create-inspection">
            {pending ? 'Creating' : 'Create and start'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
