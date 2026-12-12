'use client';
import * as React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { ReadOnlyNote } from '@/modules/admin/components/settings-ui';
import { updateOrgProfile } from '@/modules/admin/org-actions';
import type { OrgProfile } from '@/modules/admin/org-queries';
import { DAY_LABELS, DAYS, TIMEZONES, type Day, type WorkingHours } from '@/modules/admin/org-schema';

export function OrgForm({ profile, canEdit }: { profile: OrgProfile; canEdit: boolean }) {
  const router = useRouter();
  const [form, setForm] = React.useState({
    name: profile.name,
    legalName: profile.legalName ?? '',
    address: profile.address ?? '',
    reraNumber: profile.reraNumber ?? '',
    gstin: profile.gstin ?? '',
    timezone: profile.timezone,
  });
  const [hours, setHours] = React.useState<WorkingHours>(profile.workingHours);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const setDay = (d: Day, v: { open: string; close: string } | null) => setHours((h) => ({ ...h, [d]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateOrgProfile({ ...form, workingHours: hours });
      if (res.ok) {
        setErrors({});
        toast.success('Organisation profile saved');
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
      }
    });
  };

  const err = (k: string) => errors[k];
  const disabled = !canEdit || pending;

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      {!canEdit ? <ReadOnlyNote /> : null}
      <Card>
        <CardHeader>
          <CardTitle>Business details</CardTitle>
          <CardDescription>Only facts Pranjal has confirmed belong here.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field id="org-name" label="Organisation name" error={err('name')}>
            <Input id="org-name" value={form.name} onChange={set('name')} disabled={disabled} aria-invalid={!!err('name')} required />
          </Field>
          <Field id="org-legal" label="Legal name" hint="As on GST and bank records" error={err('legalName')}>
            <Input id="org-legal" value={form.legalName} onChange={set('legalName')} disabled={disabled} />
          </Field>
          <Field id="org-address" label="Office address" error={err('address')} className="md:col-span-2">
            <Textarea id="org-address" rows={3} value={form.address} onChange={set('address')} disabled={disabled} />
          </Field>
          <Field id="org-rera" label="MahaRERA agent registration" hint="Shown in the website footer" error={err('reraNumber')}>
            <Input id="org-rera" value={form.reraNumber} onChange={set('reraNumber')} disabled={disabled} className="tabular-nums" />
          </Field>
          <Field id="org-gstin" label="GSTIN" hint="Leave blank until confirmed" error={err('gstin')}>
            <Input id="org-gstin" value={form.gstin} onChange={set('gstin')} disabled={disabled} placeholder="27ABCDE1234F1Z5" aria-invalid={!!err('gstin')} className="uppercase tabular-nums" />
          </Field>
          <Field id="org-tz" label="Time zone" error={err('timezone')}>
            <NativeSelect id="org-tz" value={form.timezone} onChange={set('timezone')} disabled={disabled}>
              {TIMEZONES.map((t) => (
                <option key={t} value={t}>
                  {t === 'Asia/Kolkata' ? 'India (IST, Asia/Kolkata)' : t}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-ui-sm font-medium text-fg">Logo</span>
            <div className="flex h-16 items-center rounded-sm border border-border bg-white px-3">
              <Image src="/brand/PranjalProperties_logo_full.png" alt="Pranjal Properties logo" width={150} height={50} className="h-10 w-auto" />
            </div>
            <span className="text-caption text-fg-muted">The approved brand logo file is used everywhere and is not edited here.</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Working hours</CardTitle>
          <CardDescription>Lead routing and SLA timers only count these hours.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col divide-y divide-border">
            {DAYS.map((d) => {
              const v = hours[d];
              const dayErr = errors[`workingHours.${d}`] ?? errors.workingHours;
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 py-2">
                  <label className="flex w-36 items-center gap-2 text-ui">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={v !== null}
                      disabled={disabled}
                      onChange={(e) => setDay(d, e.target.checked ? { open: '10:00', close: '19:30' } : null)}
                    />
                    {DAY_LABELS[d]}
                  </label>
                  {v ? (
                    <div className="flex items-center gap-2">
                      <Input type="time" aria-label={`${DAY_LABELS[d]} opens`} value={v.open} onChange={(e) => setDay(d, { ...v, open: e.target.value })} disabled={disabled} className="w-32 tabular-nums" />
                      <span className="text-fg-muted">to</span>
                      <Input type="time" aria-label={`${DAY_LABELS[d]} closes`} value={v.close} onChange={(e) => setDay(d, { ...v, close: e.target.value })} disabled={disabled} className="w-32 tabular-nums" />
                    </div>
                  ) : (
                    <span className="text-ui-sm text-fg-muted">Closed</span>
                  )}
                  {dayErr?.length && v ? <span className="text-ui-sm text-danger-text">{dayErr[0]}</span> : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {canEdit ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving...' : 'Save changes'}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
