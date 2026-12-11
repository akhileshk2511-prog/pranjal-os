'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { changeMyPassword, updateMyProfile } from '@/modules/admin/profile-actions';
import type { MyProfile } from '@/modules/admin/users-queries';

const noopSubscribe = () => () => {};

const LOCALES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
  { value: 'mr', label: 'मराठी (Marathi)' },
] as const;

export function ProfileClient({ me }: { me: MyProfile }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [form, setForm] = React.useState({ fullName: me.fullName, phone: me.phone ?? '', locale: me.locale });
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pw, setPw] = React.useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();
  const [pwPending, startPw] = React.useTransition();
  const mounted = React.useSyncExternalStore(noopSubscribe, () => true, () => false);

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateMyProfile(form);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setErrors({});
      toast.success('Profile saved');
      router.refresh();
    });
  };

  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    startPw(async () => {
      const res = await changeMyPassword(pw);
      if (!res.ok) {
        setPwErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setPwErrors({});
      setPw({ current: '', next: '', confirm: '' });
      toast.success('Password changed');
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>About you</CardTitle>
          <CardDescription>Your email is {me.email}. Ask a director to change it.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2" noValidate>
            <Field id="p-name" label="Full name" error={errors.fullName}>
              <Input id="p-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} aria-invalid={!!errors.fullName} />
            </Field>
            <Field id="p-phone" label="Mobile" error={errors.phone}>
              <Input id="p-phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} aria-invalid={!!errors.phone} />
            </Field>
            <Field id="p-locale" label="Language" hint="Hindi and Marathi screens are being translated" error={errors.locale}>
              <NativeSelect id="p-locale" value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value as MyProfile['locale'] })}>
                {LOCALES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </NativeSelect>
            </Field>
            <Field id="p-theme" label="Theme" hint="Saved on this device">
              <NativeSelect id="p-theme" value={mounted ? (theme ?? 'light') : 'light'} onChange={(e) => setTheme(e.target.value)}>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">Match my device</option>
              </NativeSelect>
            </Field>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save profile'}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>Use at least 10 characters with letters and a number.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={savePassword} className="grid gap-4 sm:grid-cols-3" noValidate>
            <Field id="pw-current" label="Current password" error={pwErrors.current}>
              <Input id="pw-current" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} aria-invalid={!!pwErrors.current} />
            </Field>
            <Field id="pw-next" label="New password" error={pwErrors.next}>
              <Input id="pw-next" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} aria-invalid={!!pwErrors.next} />
            </Field>
            <Field id="pw-confirm" label="Confirm new password" error={pwErrors.confirm}>
              <Input id="pw-confirm" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} aria-invalid={!!pwErrors.confirm} />
            </Field>
            <div className="flex justify-end sm:col-span-3">
              <Button type="submit" variant="secondary" disabled={pwPending}>{pwPending ? 'Changing...' : 'Change password'}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Signed-in devices</CardTitle>
          <CardDescription>See where you are signed in and sign out of other devices.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary">
            <Link href="/app/settings/security">Open security and sessions</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
