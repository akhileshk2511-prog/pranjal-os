'use client';
// Template library: channel tabs, a list, and an editor with variable chips, lint and a live preview
// (WhatsApp bubble, SMS with part count and DLT pattern, or an email frame).
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Mail, MessageCircle, MessageSquareText, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/brand/empty-state';
import { cn } from '@/lib/utils';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { checkTemplateApprovals, deleteTemplate, saveTemplate, submitTemplate } from '../actions';
import { MERGE_FIELDS, renderTemplate, SAMPLE_CONTEXT, textToHtml, type TemplateVariable } from '../render';
import { lintTemplate, type Channel } from '../validate';
import { CATEGORIES } from '../schema';
import type { TemplateDto } from '../queries';

const CHANNEL_META: Record<Channel, { label: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }> }> = {
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  sms: { label: 'SMS', icon: MessageSquareText },
  email: { label: 'Email', icon: Mail },
};

const APPROVAL_TONE = { approved: 'success', pending: 'warning', draft: 'neutral', rejected: 'danger', paused: 'warning' } as const;

interface Draft {
  id?: string;
  channel: Channel;
  name: string;
  category: (typeof CATEGORIES)[number];
  subject: string;
  body: string;
  footer: string;
  variables: TemplateVariable[];
  dltTemplateId: string;
  senderId: string;
  buttons: TemplateDto['buttons'];
}

const blank = (channel: Channel): Draft => ({
  channel,
  name: '',
  category: channel === 'email' ? 'marketing' : 'utility',
  subject: '',
  body: 'Hi {{first_name}}, ',
  footer: '',
  variables: [{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }],
  dltTemplateId: '',
  senderId: '',
  buttons: [],
});

const toDraft = (t: TemplateDto): Draft => ({
  id: t.id,
  channel: t.channel,
  name: t.name,
  category: t.category as Draft['category'],
  subject: t.subject ?? '',
  body: t.body,
  footer: t.footer ?? '',
  variables: t.variables,
  dltTemplateId: t.dltTemplateId ?? '',
  senderId: t.senderId ?? '',
  buttons: t.buttons,
});

export function TemplatesView({ templates, canEdit, whatsappLive = false }: { templates: TemplateDto[]; canEdit: boolean; whatsappLive?: boolean }) {
  const router = useRouter();
  const [channel, setChannel] = React.useState<Channel>('whatsapp');
  const list = templates.filter((t) => t.channel === channel);
  const [draft, setDraft] = React.useState<Draft | null>(list[0] ? toDraft(list[0]) : null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const bodyRef = React.useRef<HTMLTextAreaElement>(null);
  const current = draft?.id ? templates.find((t) => t.id === draft.id) : undefined;

  const pickChannel = (c: Channel) => {
    setChannel(c);
    const first = templates.find((t) => t.channel === c);
    setDraft(first ? toDraft(first) : null);
    setErrors({});
  };

  const lint = draft ? lintTemplate({ ...draft, dltTemplateId: draft.dltTemplateId || null, senderId: draft.senderId || null }) : null;

  const insertVar = (field: string) => {
    if (!draft) return;
    const key = field === 'links' || field === 'unsubscribe' ? field : field.split('.').pop()!.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    const vars = draft.variables.some((v) => v.key === key) || key === 'links' || key === 'unsubscribe'
      ? draft.variables
      : [...draft.variables, { key, field, fallback: field === 'contact.firstName' ? 'there' : '' }];
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    const pos = el?.selectionStart ?? draft.body.length;
    const body = draft.body.slice(0, pos) + token + draft.body.slice(el?.selectionEnd ?? pos);
    setDraft({ ...draft, body, variables: vars });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos + token.length, pos + token.length);
    });
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const res = await saveTemplate({
      id: draft.id,
      channel: draft.channel,
      name: draft.name,
      category: draft.category,
      language: 'en',
      subject: draft.subject || null,
      body: draft.body,
      footer: draft.footer || null,
      variables: draft.variables,
      buttons: draft.buttons.filter((b) => b.label.trim()),
      dltTemplateId: draft.dltTemplateId || null,
      senderId: draft.senderId || null,
    });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    setErrors({});
    setDraft(toDraft(res.data));
    toast.success('Template saved');
    router.refresh();
  };

  const submit = async () => {
    if (!draft?.id) return;
    setBusy(true);
    const res = await submitTemplate({ id: draft.id });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(res.data.approval === 'approved' ? 'Approved (mock provider)' : 'Submitted for approval');
    router.refresh();
  };

  const check = async () => {
    setBusy(true);
    const res = await checkTemplateApprovals({});
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    const extra = res.data.onlyAtMeta.length;
    toast.success(res.data.changed ? `${res.data.changed} updated from Meta` : 'Nothing new from Meta', {
      description: extra ? `${extra} more on Meta that are not in the CRM: ${res.data.onlyAtMeta.slice(0, 5).join(', ')}` : undefined,
    });
    router.refresh();
  };

  const remove = async () => {
    if (!draft?.id) return;
    const res = await deleteTemplate({ id: draft.id });
    if (!res.ok) return void toast.error(res.error);
    toast.success('Template deleted');
    setDraft(null);
    router.refresh();
  };

  const preview = draft ? renderTemplate(draft.body, SAMPLE_CONTEXT, draft.variables) : '';

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <aside className="flex flex-col gap-3">
        <div role="tablist" aria-label="Channel" className="flex gap-1 rounded-lg border border-border bg-surface p-1">
          {(Object.keys(CHANNEL_META) as Channel[]).map((c) => {
            const Icon = CHANNEL_META[c].icon;
            return (
              <button
                key={c}
                role="tab"
                aria-selected={channel === c}
                onClick={() => pickChannel(c)}
                className={cn('flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-ui-sm', channel === c ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-800 dark:text-brand-100' : 'text-fg-muted hover:text-fg')}
              >
                <Icon className="size-4" aria-hidden /> {CHANNEL_META[c].label}
              </button>
            );
          })}
        </div>
        {canEdit ? (
          <Button variant="secondary" size="sm" onClick={() => setDraft(blank(channel))}>
            <Plus aria-hidden /> New {CHANNEL_META[channel].label} template
          </Button>
        ) : null}
        {canEdit && whatsappLive && channel === 'whatsapp' ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void check()}>
            <RefreshCw aria-hidden /> Check for updates from Meta
          </Button>
        ) : null}
        <ul className="flex flex-col gap-1" data-testid="template-list">
          {list.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => {
                  setDraft(toDraft(t));
                  setErrors({});
                }}
                className={cn('flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-ui-sm hover:bg-neutral-50 dark:hover:bg-surface-raised', draft?.id === t.id && 'bg-neutral-100 dark:bg-surface-raised')}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <Badge variant={APPROVAL_TONE[t.approval]}>{t.approval}</Badge>
              </button>
            </li>
          ))}
          {list.length === 0 ? <li className="px-3 py-2 text-ui-sm text-fg-muted">No {CHANNEL_META[channel].label} templates yet.</li> : null}
        </ul>
      </aside>

      {!draft ? (
        <EmptyState title="Pick a template" description="Or create one. WhatsApp templates need Meta approval and SMS templates need a DLT id before they can be sent." />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="tpl-name" label="Name" hint="Lower case with underscores, e.g. site_visit_reminder" error={errors.name}>
                <Input id="tpl-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} disabled={!canEdit} />
              </Field>
              <Field id="tpl-category" label="Category">
                <select
                  id="tpl-category"
                  className="h-9 rounded-md border border-border bg-surface px-3 text-ui"
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value as Draft['category'] })}
                  disabled={!canEdit}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {draft.channel === 'email' ? (
              <Field id="tpl-subject" label="Subject" error={errors.subject}>
                <Input id="tpl-subject" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} disabled={!canEdit} />
              </Field>
            ) : null}
            <Field id="tpl-body" label="Message" error={errors.body}>
              <Textarea id="tpl-body" ref={bodyRef} rows={8} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} disabled={!canEdit} />
            </Field>
            {canEdit ? (
              <div className="flex flex-wrap gap-1.5" aria-label="Insert a merge field">
                {MERGE_FIELDS.filter((f) => (f.field === 'unsubscribe' ? draft.channel === 'email' : true)).map((f) => (
                  <button
                    type="button"
                    key={f.field}
                    onClick={() => insertVar(f.field)}
                    className="rounded-full border border-border px-2 py-0.5 text-caption text-fg-muted hover:border-primary hover:text-fg"
                  >
                    + {f.label}
                  </button>
                ))}
              </div>
            ) : null}
            {draft.variables.length ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-ui-sm font-medium">Fallbacks</legend>
                {draft.variables.map((v, i) => (
                  <div key={v.key} className="flex items-center gap-2 text-ui-sm">
                    <code className="w-32 shrink-0 truncate text-fg-muted">{`{{${v.key}}}`}</code>
                    <Input
                      aria-label={`Fallback for ${v.key}`}
                      value={v.fallback}
                      placeholder="Used when the field is empty"
                      onChange={(e) => {
                        const variables = [...draft.variables];
                        variables[i] = { ...v, fallback: e.target.value };
                        setDraft({ ...draft, variables });
                      }}
                      disabled={!canEdit}
                    />
                    {canEdit ? (
                      <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${v.key}`} onClick={() => setDraft({ ...draft, variables: draft.variables.filter((x) => x.key !== v.key) })}>
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </fieldset>
            ) : null}
            {draft.channel !== 'email' ? (
              <Field id="tpl-footer" label="Footer (optional)" hint={draft.channel === 'whatsapp' ? 'For example: Reply STOP to opt out' : undefined}>
                <Input id="tpl-footer" value={draft.footer} onChange={(e) => setDraft({ ...draft, footer: e.target.value })} disabled={!canEdit} />
              </Field>
            ) : null}
            {draft.channel === 'whatsapp' ? (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-ui-sm font-medium">Reply buttons (optional)</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[0, 1, 2].map((i) => {
                    const b = draft.buttons[i];
                    return (
                      <Input
                        key={i}
                        aria-label={`Button ${i + 1}`}
                        placeholder={['Book a visit', 'Call me', 'Not interested'][i]}
                        maxLength={25}
                        value={b?.label ?? ''}
                        disabled={!canEdit || i > draft.buttons.length || (!!b && b.kind !== 'quick_reply')}
                        onChange={(e) => {
                          const buttons = [...draft.buttons];
                          buttons[i] = { kind: 'quick_reply', label: e.target.value };
                          setDraft({ ...draft, buttons: e.target.value ? buttons : buttons.filter((_, j) => j !== i) });
                        }}
                      />
                    );
                  })}
                </div>
                <p className="text-caption text-fg-muted">The customer taps one and it arrives as their reply.</p>
              </fieldset>
            ) : null}
            {current?.approval === 'rejected' && current.rejectionReason ? <p className="text-ui-sm text-danger-text">{current.rejectionReason}</p> : null}
            {draft.channel === 'sms' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="tpl-dlt" label="DLT template id" hint="19 digits from the operator portal" error={errors.dltTemplateId}>
                  <Input id="tpl-dlt" inputMode="numeric" value={draft.dltTemplateId} onChange={(e) => setDraft({ ...draft, dltTemplateId: e.target.value })} disabled={!canEdit} />
                </Field>
                <Field id="tpl-sender" label="Header (sender id)" hint="6 letters, e.g. PRNJAL" error={errors.senderId}>
                  <Input id="tpl-sender" value={draft.senderId} onChange={(e) => setDraft({ ...draft, senderId: e.target.value.toUpperCase() })} disabled={!canEdit} />
                </Field>
              </div>
            ) : null}

            {lint && (lint.errors.length || lint.warnings.length) ? (
              <ul className="flex flex-col gap-1 rounded-md border border-border bg-neutral-50 p-3 text-ui-sm dark:bg-surface-raised" aria-label="Checks">
                {lint.errors.map((e) => (
                  <li key={e} className="text-danger-text">
                    {e}
                  </li>
                ))}
                {lint.warnings.map((w) => (
                  <li key={w} className="text-warning-text">
                    {w}
                  </li>
                ))}
              </ul>
            ) : null}

            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
                {draft.id && draft.channel !== 'email' && current?.approval !== 'approved' ? (
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => void submit()}>
                    <Send aria-hidden /> Submit for approval
                  </Button>
                ) : null}
                {current?.approval === 'approved' ? (
                  <span className="inline-flex items-center gap-1 text-ui-sm text-success-text">
                    <CheckCircle2 className="size-4" aria-hidden /> Approved
                  </span>
                ) : null}
                {draft.id ? (
                  <Button type="button" variant="ghost" className="ml-auto" onClick={() => void remove()}>
                    <Trash2 aria-hidden /> Delete
                  </Button>
                ) : null}
              </div>
            ) : null}
          </form>

          <section aria-label="Preview" className="flex flex-col gap-2">
            <h2 className="text-ui-sm font-semibold text-fg-muted">Preview with sample data</h2>
            {draft.channel === 'email' ? (
              <div className="overflow-hidden rounded-lg border border-border bg-white text-neutral-900">
                <div className="border-b border-neutral-200 px-4 py-2 text-ui-sm">
                  <strong>{renderTemplate(draft.subject, SAMPLE_CONTEXT, draft.variables) || 'No subject'}</strong>
                </div>
                <div className="prose-sm px-4 py-3 text-ui-sm [&_a]:text-brand-700 [&_a]:underline [&_p]:mb-2" dangerouslySetInnerHTML={{ __html: textToHtml(preview) }} />
              </div>
            ) : (
              <div className={cn('rounded-xl p-4', draft.channel === 'whatsapp' ? 'bg-[#e5ddd5] dark:bg-neutral-800' : 'bg-neutral-100 dark:bg-surface-raised')}>
                <div className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-ui-sm text-neutral-900 shadow-sm" data-testid="template-preview">
                  {preview}
                  {draft.footer ? <p className="mt-1 text-caption text-neutral-500">{draft.footer}</p> : null}
                </div>
                {draft.buttons.map((b, i) => (
                  <p key={i} className="mt-1 max-w-[85%] rounded-lg bg-white px-3 py-1.5 text-center text-ui-sm text-info">{b.label}</p>
                ))}
              </div>
            )}
            {draft.channel === 'sms' && lint?.segments ? (
              <p className="text-caption text-fg-muted">
                {lint.segments} SMS part{lint.segments === 1 ? '' : 's'}. DLT pattern: <code className="break-all">{lint.dltPattern}</code>
              </p>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
