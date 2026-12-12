'use client';
// Raise a repair from the tenant portal. Plain form, works on a phone with one thumb.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { raiseRepair } from '../actions';

const CATS = [
  ['plumbing', 'Plumbing'],
  ['electrical', 'Electrical'],
  ['appliance', 'Appliance'],
  ['carpentry', 'Carpentry'],
  ['painting', 'Painting'],
  ['pest', 'Pest control'],
  ['society', 'Society or building'],
  ['other', 'Something else'],
] as const;

const selectCls = 'h-11 w-full rounded-sm border border-border bg-surface px-3 text-ui';

export function RepairForm({ leases }: { leases: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const formRef = React.useRef<HTMLFormElement>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const r = await raiseRepair({
        leaseId: String(f.get('leaseId') ?? ''),
        title: String(f.get('title') ?? ''),
        description: String(f.get('description') ?? '') || undefined,
        category: String(f.get('category') ?? 'other') as (typeof CATS)[number][0],
        priority: (String(f.get('priority') ?? 'normal') as 'normal' | 'high' | 'urgent'),
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      formRef.current?.reset();
      toast.success(`Repair ${r.data.ref} raised. We will call you soon.`);
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-3 rounded-md border border-border bg-surface p-4" data-testid="repair-form">
      {leases.length > 1 ? (
        <div className="space-y-1">
          <Label htmlFor="r-lease">Home</Label>
          <select id="r-lease" name="leaseId" className={selectCls}>
            {leases.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="leaseId" value={leases[0]?.id ?? ''} />
      )}
      <div className="space-y-1">
        <Label htmlFor="r-title">What needs fixing?</Label>
        <Input id="r-title" name="title" required minLength={3} maxLength={140} placeholder="Kitchen tap is leaking" aria-invalid={!!errors.title} />
        {errors.title ? <p className="text-caption text-danger-text">{errors.title[0]}</p> : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="r-cat">Type</Label>
          <select id="r-cat" name="category" className={selectCls} defaultValue="plumbing">
            {CATS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="r-pri">How urgent?</Label>
          <select id="r-pri" name="priority" className={selectCls} defaultValue="normal">
            <option value="normal">Can wait a few days</option>
            <option value="high">Soon, within a day</option>
            <option value="urgent">Urgent, today</option>
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="r-desc">More detail (optional)</Label>
        <Textarea id="r-desc" name="description" rows={3} maxLength={2000} placeholder="Where it is, since when, a good time to visit" />
      </div>
      <Button type="submit" disabled={pending} className="w-full" data-testid="repair-submit">
        {pending ? 'Sending' : 'Raise repair'}
      </Button>
    </form>
  );
}
