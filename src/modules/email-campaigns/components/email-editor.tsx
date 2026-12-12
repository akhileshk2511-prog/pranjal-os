'use client';
// Email campaign editor: copy, up to six listing cards, a call to action and the audience, with a live preview.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { AudiencePicker, type AudienceOptions } from '@/modules/broadcasts/components/audience-picker';
import { previewBroadcastAudience } from '@/modules/broadcasts/actions';
import { emailPreview, saveEmailCampaign, sendEmailCampaign, sendTestEmail } from '../actions';
import type { EditorListing, EditorValue } from '../schema';

export function EmailEditor({ initial, listings, options }: { initial: EditorValue; listings: EditorListing[]; options: AudienceOptions }) {
  const router = useRouter();
  const [v, setV] = React.useState<EditorValue>(initial);
  const [html, setHtml] = React.useState('');
  const [count, setCount] = React.useState<{ eligible: number; total: number } | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const set = <K extends keyof EditorValue>(k: K, val: EditorValue[K]) => setV((s) => ({ ...s, [k]: val }));

  const payload = React.useMemo(
    () => ({
      id: v.id,
      name: v.name || 'Untitled',
      subject: v.subject,
      fromName: v.fromName,
      design: { preheader: v.preheader, intro: v.intro, listingIds: v.listingIds, outro: v.outro, ctaLabel: v.ctaLabel, ctaUrl: v.ctaUrl },
      audience: v.audience,
    }),
    [v],
  );

  React.useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const res = await emailPreview({ ...payload, name: payload.name.length < 3 ? 'Untitled' : payload.name, subject: payload.subject.length < 3 ? 'Subject' : payload.subject, design: { ...payload.design, intro: payload.design.intro || ' ' } });
      if (live && res.ok) setHtml(res.data.html);
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [payload]);

  React.useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (v.audience.kind === 'tag' && v.audience.tagIds.length === 0) return setCount(null);
      const res = await previewBroadcastAudience({ channel: 'email', audience: v.audience });
      if (live && res.ok) setCount({ eligible: res.data.eligible, total: res.data.total });
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [v.audience]);

  const save = async (): Promise<string | null> => {
    setBusy(true);
    const res = await saveEmailCampaign(payload);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return null;
    }
    setErrors({});
    if (!v.id) {
      set('id', res.data.id);
      router.replace(`/app/email-campaigns/${res.data.id}`);
    }
    return res.data.id;
  };

  return (
    <div className="grid gap-8 xl:grid-cols-[1fr_38rem]">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save().then((id) => id && toast.success('Draft saved'));
        }}
      >
        <Field id="e-name" label="Campaign name" error={errors.name}>
          <Input id="e-name" value={v.name} onChange={(e) => set('name', e.target.value)} required minLength={3} placeholder="Weekly picks, rentals" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="e-subject" label="Subject" error={errors.subject}>
            <Input id="e-subject" value={v.subject} onChange={(e) => set('subject', e.target.value)} required />
          </Field>
          <Field id="e-from" label="From name" error={errors.fromName}>
            <Input id="e-from" value={v.fromName} onChange={(e) => set('fromName', e.target.value)} required />
          </Field>
        </div>
        <Field id="e-pre" label="Preview text" hint="Shown after the subject in most inboxes">
          <Input id="e-pre" value={v.preheader} onChange={(e) => set('preheader', e.target.value)} />
        </Field>
        <Field id="e-intro" label="Opening" hint="Use {{first_name}} for the first name; blank names become there">
          <Textarea id="e-intro" rows={5} value={v.intro} onChange={(e) => set('intro', e.target.value)} />
        </Field>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-ui-sm font-medium">Listings (up to 6)</legend>
          <div className="grid max-h-52 gap-1 overflow-y-auto rounded-sm border border-border p-2">
            {listings.map((l) => {
              const on = v.listingIds.includes(l.id);
              return (
                <label key={l.id} className="flex items-center gap-2 text-ui-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={on}
                    disabled={!on && v.listingIds.length >= 6}
                    onChange={() => set('listingIds', on ? v.listingIds.filter((x) => x !== l.id) : [...v.listingIds, l.id])}
                  />
                  <span className="truncate">{l.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="e-cta" label="Button label (optional)">
            <Input id="e-cta" value={v.ctaLabel} onChange={(e) => set('ctaLabel', e.target.value)} placeholder="See all rentals" />
          </Field>
          <Field id="e-ctaurl" label="Button link" error={errors['design.ctaUrl']}>
            <Input id="e-ctaurl" type="url" value={v.ctaUrl} onChange={(e) => set('ctaUrl', e.target.value)} placeholder="https://" />
          </Field>
        </div>
        <Field id="e-outro" label="Closing">
          <Textarea id="e-outro" rows={3} value={v.outro} onChange={(e) => set('outro', e.target.value)} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-ui-sm font-medium">Audience</legend>
          <AudiencePicker value={v.audience} onChange={(a) => set('audience', a)} options={options} />
          {count ? (
            <p className="text-ui-sm text-fg-muted" data-testid="email-audience-count">
              {count.eligible.toLocaleString('en-IN')} of {count.total.toLocaleString('en-IN')} can receive it. The rest have no email, no email consent, unsubscribed or bounced.
            </p>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" disabled={busy}>
            <Save aria-hidden /> Save draft
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              const id = await save();
              if (!id) return;
              const r = await sendTestEmail({ id });
              if (r.ok) toast.success(`Test sent to ${r.data.to}`, { description: 'Open the dev mailbox to see it.' });
              else toast.error(r.error);
            }}
          >
            <FlaskConical aria-hidden /> Send test to me
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={async () => {
              const id = await save();
              if (!id) return;
              setBusy(true);
              const r = await sendEmailCampaign({ id });
              setBusy(false);
              if (!r.ok) return void toast.error(r.error);
              toast.success(`Sending to ${(r.data.total - r.data.skipped).toLocaleString('en-IN')} people`, { description: r.data.skipped ? `${r.data.skipped} skipped for consent or opt-out` : undefined });
              router.refresh();
            }}
          >
            <Send aria-hidden /> Send now
          </Button>
        </div>
      </form>
      <section aria-label="Email preview" className="flex flex-col gap-2">
        <h2 className="text-ui-sm font-semibold text-fg-muted">Preview</h2>
        <iframe title="Email preview" srcDoc={html} sandbox="" className="h-[80vh] w-full rounded-lg border border-border bg-white" />
      </section>
    </div>
  );
}
