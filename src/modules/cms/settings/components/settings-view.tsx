'use client';
// Site settings: public contact details, social links and the notice bar above the header.
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { saveSiteSettings } from '../actions';
import type { SiteSettings } from '../schema';

function Section({ title, description, children, onSave, pending, canEdit, testId }: { title: string; description: string; children: React.ReactNode; onSave: () => void; pending: boolean; canEdit: boolean; testId: string }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-5">
      <h2 className="text-ui font-semibold">{title}</h2>
      <p className="mb-4 text-ui-sm text-fg-muted">{description}</p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      {canEdit ? <Button className="mt-4" onClick={onSave} disabled={pending} data-testid={testId}>Save</Button> : null}
    </section>
  );
}

export function SettingsView({ initial, canEdit }: { initial: SiteSettings; canEdit: boolean }) {
  const [s, setS] = React.useState(initial);
  const [errors, setErrors] = React.useState<Record<string, FieldErrors>>({});
  const [pending, start] = React.useTransition();

  const save = <K extends keyof SiteSettings>(key: K) =>
    start(async () => {
      const r = await saveSiteSettings({ key, value: s[key] } as Parameters<typeof saveSiteSettings>[0]);
      if (!r.ok) {
        const fe: FieldErrors = {};
        for (const [k, v] of Object.entries(r.fieldErrors ?? {})) fe[k.replace(/^value\./, '')] = v;
        setErrors({ ...errors, [key]: fe });
        toast.error(r.error);
        return;
      }
      setErrors({ ...errors, [key]: {} });
      toast.success('Saved. The website shows it now');
    });

  const c = s.contact;
  const so = s.social;
  const a = s.announcement;
  const err = (k: keyof SiteSettings, f: string) => errors[k]?.[f];

  return (
    <div className="flex flex-col gap-6">
      <Section title="Contact details" description="Shown in the header, footer and on contact buttons. Blank fields use the organisation profile." onSave={() => save('contact')} pending={pending} canEdit={canEdit} testId="save-contact">
        <Field id="st-phone" label="Phone" error={err('contact', 'phone')}><Input id="st-phone" value={c.phone} onChange={(e) => setS({ ...s, contact: { ...c, phone: e.target.value } })} inputMode="tel" /></Field>
        <Field id="st-wa" label="WhatsApp number" error={err('contact', 'whatsapp')}><Input id="st-wa" value={c.whatsapp} onChange={(e) => setS({ ...s, contact: { ...c, whatsapp: e.target.value } })} inputMode="tel" /></Field>
        <Field id="st-email" label="Email" error={err('contact', 'email')}><Input id="st-email" type="email" value={c.email} onChange={(e) => setS({ ...s, contact: { ...c, email: e.target.value } })} /></Field>
        <Field id="st-addr" label="Office address" error={err('contact', 'address')}><Input id="st-addr" value={c.address} onChange={(e) => setS({ ...s, contact: { ...c, address: e.target.value } })} /></Field>
      </Section>
      <Section title="Social profiles" description="Full https:// links. Used for search engine profile links." onSave={() => save('social')} pending={pending} canEdit={canEdit} testId="save-social">
        {(['instagram', 'facebook', 'youtube', 'linkedin', 'x'] as const).map((k) => (
          <Field key={k} id={`st-${k}`} label={k === 'x' ? 'X' : k[0]!.toUpperCase() + k.slice(1)} error={err('social', k)}>
            <Input id={`st-${k}`} value={so[k]} onChange={(e) => setS({ ...s, social: { ...so, [k]: e.target.value } })} placeholder="https://" />
          </Field>
        ))}
      </Section>
      <Section title="Notice bar" description="A one-line message above the header on every page, for example office holiday timings." onSave={() => save('announcement')} pending={pending} canEdit={canEdit} testId="save-announcement">
        <label className="flex items-center gap-2 text-ui sm:col-span-2">
          <Switch checked={a.enabled} onCheckedChange={(v) => setS({ ...s, announcement: { ...a, enabled: v } })} aria-label="Show the notice bar" /> Show the notice bar
        </label>
        <Field id="st-ann" label="Message" error={err('announcement', 'text')}><Input id="st-ann" maxLength={140} value={a.text} onChange={(e) => setS({ ...s, announcement: { ...a, text: e.target.value } })} /></Field>
        <Field id="st-ann-href" label="Link (optional)" error={err('announcement', 'href')}><Input id="st-ann-href" value={a.href} onChange={(e) => setS({ ...s, announcement: { ...a, href: e.target.value } })} placeholder="/contact" /></Field>
      </Section>
    </div>
  );
}
