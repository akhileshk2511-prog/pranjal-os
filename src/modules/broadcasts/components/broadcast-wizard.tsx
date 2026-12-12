'use client';
// New broadcast: name, channel, approved template, audience with a live consent check, then send now or schedule.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Send, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { SKIP_LABEL, type SkipReason } from '@/modules/outbound/eligibility';
import { createBroadcastAction, previewBroadcastAudience } from '../actions';
import { DEFAULT_AUDIENCE, type Audience } from '../schema';
import { AudiencePicker, type AudienceOptions } from './audience-picker';

export interface WizardTemplate {
  id: string;
  name: string;
  channel: string;
  category: string;
  approval: string;
}

interface Preview {
  total: number;
  eligible: number;
  skipped: Partial<Record<SkipReason, number>>;
  sample: { name: string; body: string }[];
  label: string;
}

export function BroadcastWizard({ templates, options }: { templates: WizardTemplate[]; options: AudienceOptions }) {
  const router = useRouter();
  const [name, setName] = React.useState('');
  const [channel, setChannel] = React.useState<'whatsapp' | 'sms'>('whatsapp');
  const usable = templates.filter((t) => t.channel === channel);
  const [templateId, setTemplateId] = React.useState<string>(usable.find((t) => t.approval === 'approved')?.id ?? '');
  const [audience, setAudience] = React.useState<Audience>(DEFAULT_AUDIENCE);
  const [when, setWhen] = React.useState<'now' | 'later'>('now');
  const [at, setAt] = React.useState('');
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const tpl = templates.find((t) => t.id === templateId);

  const pickChannel = (c: 'whatsapp' | 'sms') => {
    setChannel(c);
    setTemplateId(templates.find((t) => t.channel === c && t.approval === 'approved')?.id ?? '');
  };

  // Live audience check, debounced.
  React.useEffect(() => {
    let live = true;
    const empty = audience.kind === 'tag' && audience.tagIds.length === 0;
    const t = setTimeout(async () => {
      if (empty) {
        setPreview(null);
        setChecking(false);
        return;
      }
      setChecking(true);
      const res = await previewBroadcastAudience({ channel, templateId: templateId || undefined, audience });
      if (!live) return;
      setChecking(false);
      if (res.ok) setPreview(res.data);
      else toast.error(res.error);
    }, empty ? 0 : 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [channel, templateId, audience]);

  const submit = async () => {
    setBusy(true);
    const res = await createBroadcastAction({
      name,
      channel,
      templateId,
      audience,
      scheduledAt: when === 'later' && at ? new Date(at).toISOString() : undefined,
      sendNow: when === 'now',
      throttlePerMinute: 60,
    });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    toast.success(when === 'now' ? `Sending to ${res.data.total - res.data.skipped} people` : 'Broadcast scheduled');
    router.push(`/app/broadcasts/${res.data.id}`);
  };

  const skippedTotal = preview ? preview.total - preview.eligible : 0;
  return (
    <form
      className="grid gap-8 lg:grid-cols-[1fr_22rem]"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-5">
        <Field id="b-name" label="Name" hint="Only your team sees this" error={errors.name}>
          <Input id="b-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New rentals in Lokhandwala, March" required minLength={3} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="b-channel" label="Channel">
            <NativeSelect id="b-channel" value={channel} onChange={(e) => pickChannel(e.target.value as 'whatsapp' | 'sms')}>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </NativeSelect>
          </Field>
          <Field id="b-template" label="Template" hint={usable.length ? undefined : 'No templates for this channel yet'} error={errors.templateId}>
            <NativeSelect id="b-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
              <option value="">Pick a template</option>
              {usable.map((t) => (
                <option key={t.id} value={t.id} disabled={t.approval !== 'approved'}>
                  {t.name} ({t.category}{t.approval !== 'approved' ? `, ${t.approval}` : ''})
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <p className="-mt-3 text-caption text-fg-muted">
          Only approved templates can be broadcast. <Link href="/app/templates" className="text-primary hover:underline">Manage templates</Link>
        </p>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-ui-sm font-medium">Audience</legend>
          <AudiencePicker value={audience} onChange={setAudience} options={options} />
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-ui-sm font-medium">When</legend>
          <div className="flex flex-wrap items-center gap-4 text-ui-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="when" checked={when === 'now'} onChange={() => setWhen('now')} /> Send now
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="when" checked={when === 'later'} onChange={() => setWhen('later')} /> Schedule
            </label>
            {when === 'later' ? <Input type="datetime-local" aria-label="Send at" className="w-56" value={at} onChange={(e) => setAt(e.target.value)} required /> : null}
          </div>
          {channel === 'sms' && tpl?.category === 'marketing' ? <p className="text-caption text-fg-muted">Promotional SMS only goes out between 9 AM and 9 PM; anything outside waits for the morning.</p> : null}
        </fieldset>
      </div>

      <aside className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4" aria-label="Audience check" aria-busy={checking}>
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-success-text" aria-hidden />
          <h2 className="text-ui font-semibold">Consent check</h2>
        </div>
        {preview ? (
          <>
            <p className="text-ui-sm text-fg-muted">{preview.label}</p>
            <p data-testid="audience-count">
              <span className="font-display text-h3 font-semibold tabular-nums">{preview.eligible.toLocaleString('en-IN')}</span>{' '}
              <span className="text-ui-sm text-fg-muted">of {preview.total.toLocaleString('en-IN')} will receive it</span>
            </p>
            {skippedTotal > 0 ? (
              <ul className="flex flex-col gap-1 text-ui-sm" data-testid="audience-skips">
                {Object.entries(preview.skipped).map(([k, n]) => (
                  <li key={k} className="flex justify-between">
                    <span>{SKIP_LABEL[k as SkipReason] ?? k}</span>
                    <Badge variant="warning">{n} skipped</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ui-sm text-success-text">Nobody is skipped.</p>
            )}
            {preview.sample.length ? (
              <div className="flex flex-col gap-2">
                <h3 className="text-caption font-semibold uppercase tracking-wide text-fg-muted">Sample</h3>
                {preview.sample.slice(0, 2).map((s) => (
                  <div key={s.name} className="rounded-md bg-neutral-50 p-2 text-ui-sm whitespace-pre-wrap dark:bg-surface-raised">
                    <p className="mb-1 text-caption text-fg-muted">To {s.name}</p>
                    {s.body}
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-ui-sm text-fg-muted">{checking ? 'Checking the audience...' : 'Pick an audience to see who will receive it.'}</p>
        )}
        <Button type="submit" disabled={busy || !templateId || !preview?.eligible}>
          <Send aria-hidden /> {when === 'now' ? `Send to ${preview?.eligible.toLocaleString('en-IN') ?? 0}` : 'Schedule'}
        </Button>
      </aside>
    </form>
  );
}
