'use client';
// Forms builder: list on the left, field editor on the right. Every reply becomes a lead through
// captureLead; the name and mobile fields are required so that always works.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { deleteForm, loadSubmissions, saveForm } from '../actions';
import type { FormRow, SubmissionRow } from '../queries';
import { DEFAULT_CONSENT, FIELD_TYPE_LABEL, FIELD_TYPES, MAP_TO, MAP_TO_LABEL, type FormField } from '../schema';

const sel = 'h-9 rounded-md border border-border bg-surface px-2 text-ui';

interface Draft {
  id?: string;
  key: string;
  name: string;
  fields: (FormField & { optionsText?: string })[];
  consentText: string;
  successMessage: string;
  sourceKey: string;
  isActive: boolean;
}

const blank = (): Draft => ({
  key: '',
  name: '',
  fields: [
    { name: 'name', label: 'Your name', type: 'text', required: true, mapTo: 'name' },
    { name: 'phone', label: 'Mobile number', type: 'phone', required: true, mapTo: 'phone' },
    { name: 'email', label: 'Email', type: 'email', required: false, mapTo: 'email' },
  ],
  consentText: DEFAULT_CONSENT,
  successMessage: 'Thank you. We will be in touch shortly.',
  sourceKey: '',
  isActive: true,
});

function toDraft(f: FormRow): Draft {
  return { id: f.id, key: f.key, name: f.name, fields: f.fields.map((x) => ({ ...x, optionsText: (x.options ?? []).join('\n') })), consentText: f.consentText, successMessage: f.successMessage ?? '', sourceKey: f.sourceKey, isActive: f.isActive };
}

export function FormsView({ forms, canEdit, canSeeSubmissions }: { forms: FormRow[]; canEdit: boolean; canSeeSubmissions: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft | null>(forms[0] ? toDraft(forms[0]) : null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [subs, setSubs] = React.useState<SubmissionRow[] | string | null>(null);
  const [pending, start] = React.useTransition();
  const current = forms.find((f) => f.id === draft?.id);

  const setField = (i: number, patch: Partial<Draft['fields'][number]>) => draft && setDraft({ ...draft, fields: draft.fields.map((f, k) => (k === i ? { ...f, ...patch } : f)) });

  function save() {
    if (!draft) return;
    start(async () => {
      const r = await saveForm({
        ...(draft.id ? { id: draft.id } : {}),
        key: draft.key,
        name: draft.name,
        fields: draft.fields.map(({ optionsText, ...f }) => ({ ...f, ...(f.type === 'select' ? { options: (optionsText ?? '').split('\n').map((o) => o.trim()).filter(Boolean) } : { options: undefined }) })),
        consentText: draft.consentText,
        successMessage: draft.successMessage,
        sourceKey: draft.sourceKey,
        isActive: draft.isActive,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      setDraft({ ...draft, id: r.data.id });
      toast.success(`Form saved${r.data.consentVersion !== 'v1' ? `. Consent notice is now ${r.data.consentVersion}` : ''}`);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-2">
        {canEdit ? <Button variant="secondary" onClick={() => { setErrors({}); setSubs(null); setDraft(blank()); }} data-testid="new-form"><Plus aria-hidden /> New form</Button> : null}
        <ul className="flex flex-col gap-1">
          {forms.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => { setErrors({}); setSubs(null); setDraft(toDraft(f)); }} className={cn('w-full rounded-md px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-surface-raised', draft?.id === f.id && 'bg-neutral-100 dark:bg-surface-raised')}>
                <span className="block text-ui font-medium">{f.name}</span>
                <span className="block text-caption text-fg-muted">
                  {f.key} · {f.submissions} {f.submissions === 1 ? 'reply' : 'replies'}{f.isActive ? '' : ' · off'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {draft ? (
        <section className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="fm-name" label="Form name" error={errors.name}>
              <Input id="fm-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field id="fm-key" label="Key" hint="Used to place the form on pages" error={errors.key}>
              <Input id="fm-key" value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} />
            </Field>
          </div>
          <div>
            <h3 className="mb-2 text-ui font-semibold">Fields</h3>
            {errors.fields?.length ? <p role="alert" className="mb-2 text-ui-sm text-danger-text">{errors.fields[0]}</p> : null}
            <ol className="flex flex-col gap-2">
              {draft.fields.map((f, i) => (
                <li key={i} className="grid gap-2 rounded-md border border-border p-3 md:grid-cols-[1.3fr_1fr_1fr_1fr_auto]" data-testid="form-field-row">
                  <Input aria-label="Label" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} />
                  <Input aria-label="Field name" value={f.name} onChange={(e) => setField(i, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} className="font-mono text-ui-sm" />
                  <select aria-label="Type" className={sel} value={f.type} onChange={(e) => setField(i, { type: e.target.value as FormField['type'] })}>
                    {FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
                  </select>
                  <select aria-label="Goes to" className={sel} value={f.mapTo} onChange={(e) => setField(i, { mapTo: e.target.value as FormField['mapTo'] })}>
                    {MAP_TO.map((m) => <option key={m} value={m}>{MAP_TO_LABEL[m]}</option>)}
                  </select>
                  <div className="flex items-center gap-1">
                    <label className="mr-1 flex items-center gap-1 text-ui-sm"><input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} className="accent-brand-600" /> Required</label>
                    <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => { const fs = [...draft.fields]; [fs[i - 1], fs[i]] = [fs[i]!, fs[i - 1]!]; setDraft({ ...draft, fields: fs }); }}><ArrowUp aria-hidden /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === draft.fields.length - 1} onClick={() => { const fs = [...draft.fields]; [fs[i + 1], fs[i]] = [fs[i]!, fs[i + 1]!]; setDraft({ ...draft, fields: fs }); }}><ArrowDown aria-hidden /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.label}`} onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, k) => k !== i) })}><Trash2 aria-hidden /></Button>
                  </div>
                  {f.type === 'select' ? (
                    <Textarea aria-label="Options, one per line" rows={3} placeholder="One option per line" value={f.optionsText ?? ''} onChange={(e) => setField(i, { optionsText: e.target.value })} className="md:col-span-5" />
                  ) : null}
                </li>
              ))}
            </ol>
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => setDraft({ ...draft, fields: [...draft.fields, { name: `field_${draft.fields.length + 1}`, label: 'New field', type: 'text', required: false, mapTo: 'none' }] })}>
              <Plus aria-hidden /> Add field
            </Button>
          </div>
          <Field id="fm-consent" label="Consent text (DPDP)" hint="Shown next to a tick box people must tick. Changing it starts a new notice version." error={errors.consentText}>
            <Textarea id="fm-consent" rows={3} value={draft.consentText} onChange={(e) => setDraft({ ...draft, consentText: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="fm-success" label="Thank you message" error={errors.successMessage}>
              <Input id="fm-success" value={draft.successMessage} onChange={(e) => setDraft({ ...draft, successMessage: e.target.value })} />
            </Field>
            <Field id="fm-source" label="Lead source key" hint="Blank means website" error={errors.sourceKey}>
              <Input id="fm-source" value={draft.sourceKey} onChange={(e) => setDraft({ ...draft, sourceKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} placeholder="website" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-ui">
            <Switch checked={draft.isActive} onCheckedChange={(c) => setDraft({ ...draft, isActive: c })} /> Accepting replies
          </label>
          {canEdit ? (
            <div className="flex gap-2">
              <Button onClick={save} disabled={pending} data-testid="save-form">{pending ? 'Saving' : 'Save form'}</Button>
              {draft.id ? (
                <Button variant="ghost" disabled={pending} onClick={() => start(async () => {
                  if (!window.confirm('Delete this form? Pages using it will show a message instead.')) return;
                  const r = await deleteForm({ id: draft.id! });
                  if (r.ok) {
                    setDraft(null);
                    router.refresh();
                  } else toast.error(r.error);
                })}><Trash2 aria-hidden /> Delete</Button>
              ) : null}
            </div>
          ) : null}
          {current ? (
            <div className="border-t border-border pt-4">
              <div className="flex items-center gap-2">
                <h3 className="text-ui font-semibold">Replies</h3>
                <Badge variant="neutral">{current.submissions}</Badge>
                {current.lastSubmissionAt ? <span className="text-caption text-fg-muted">Last on {formatDate(current.lastSubmissionAt)}</span> : null}
              </div>
              {canSeeSubmissions ? (
                subs === null ? (
                  <Button variant="link" className="px-0" onClick={() => start(async () => { const r = await loadSubmissions(current.id); setSubs(r.ok ? r.rows : r.error); })}>Show recent replies</Button>
                ) : typeof subs === 'string' ? (
                  <p className="text-ui-sm text-fg-muted">{subs}</p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-1 text-ui-sm">
                    {subs.map((s) => (
                      <li key={s.id} className="flex gap-3">
                        <span className="text-fg-muted">{formatDate(s.createdAt)}</span>
                        {s.leadCode ? <a className="text-primary hover:underline" href={`/app/leads/${s.leadCode}`}>{s.leadCode}</a> : null}
                        <span className="truncate text-fg-muted">{s.pageUrl}</span>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <p className="mt-1 text-ui-sm text-fg-muted">Each reply becomes a lead for the sales team. Replies include contact details, so they are not shown here.</p>
              )}
            </div>
          ) : null}
        </section>
      ) : (
        <p className="text-fg-muted">Pick a form or create one.</p>
      )}
    </div>
  );
}
