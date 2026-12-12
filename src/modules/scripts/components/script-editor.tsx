'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, History, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/brand/empty-state';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { archiveScript, restoreScriptVersion, saveScript } from '../actions';
import { renderScript, sampleVars, SCRIPT_VARIABLES, type ScriptContent } from '../render';
import { QUICK_FIELDS } from '../schema';
import type { ScriptRow } from '../queries';

export interface ScriptVersion { id: string; version: number; updatedAt: string; isActive: boolean }

const BLANK: ScriptContent = {
  sections: [
    { title: 'Opening', body: 'Hi {{lead.first_name | there}}, this is {{caller.first_name}} from {{org.name}}. You enquired about a {{lead.bhk | home}} in {{lead.locality | Andheri West}}. Is this a good time?' },
  ],
  objections: [],
  quickFields: ['bhk', 'budget', 'localities'],
};

export function ScriptEditor({
  scripts,
  versions,
  selectedId,
  canEdit,
}: {
  scripts: ScriptRow[];
  versions: Record<string, ScriptVersion[]>;
  selectedId: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const selected = scripts.find((s) => s.id === selectedId) ?? null;
  const [isNew, setIsNew] = React.useState(scripts.length === 0);
  const [name, setName] = React.useState(selected?.name ?? '');
  const [content, setContent] = React.useState<ScriptContent>(selected?.content ?? BLANK);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [focusSection, setFocusSection] = React.useState(0);
  const bodyRefs = React.useRef<(HTMLTextAreaElement | null)[]>([]);

  // Reset the form when another script (or a new version of it) is selected.
  const selKey = selected ? `${selected.id}:${selected.version}` : '';
  const [seenKey, setSeenKey] = React.useState(selKey);
  if (seenKey !== selKey) {
    setSeenKey(selKey);
    if (selected) {
      setIsNew(false);
      setName(selected.name);
      setContent(selected.content);
      setErrors({});
    }
  }

  const dirty = isNew || !selected || name !== selected.name || JSON.stringify(content) !== JSON.stringify(selected.content);
  const vars = React.useMemo(() => sampleVars(), []);

  function update(fn: (c: ScriptContent) => ScriptContent) {
    setContent((c) => fn(structuredClone(c)));
  }

  function insertVar(key: string) {
    const i = focusSection;
    const el = bodyRefs.current[i];
    const token = `{{${key}}}`;
    update((c) => {
      const s = c.sections[i];
      if (!s) return c;
      const at = el?.selectionStart ?? s.body.length;
      s.body = s.body.slice(0, at) + token + s.body.slice(at);
      return c;
    });
    requestAnimationFrame(() => el?.focus());
  }

  async function onSave() {
    setSaving(true);
    const res = await saveScript({ scriptId: isNew ? undefined : selected?.id, name, content });
    setSaving(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    setErrors({});
    toast.success(`Saved ${res.data.name} as version ${res.data.version}`, { description: 'Queues using this script show it on the next call.' });
    setIsNew(false);
    router.replace(`/app/settings/scripts?id=${res.data.id}`);
    router.refresh();
  }

  async function onRestore(v: ScriptVersion) {
    const res = await restoreScriptVersion({ scriptId: v.id });
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Version ${v.version} is live again as version ${res.data.version}`);
    router.replace(`/app/settings/scripts?id=${res.data.id}`);
    router.refresh();
  }

  async function onArchive() {
    if (!selected) return;
    const res = await archiveScript({ scriptId: selected.id, archived: true });
    if (!res.ok) return void toast.error(res.error);
    toast('Script archived', {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          await archiveScript({ scriptId: selected.id, archived: false });
          router.refresh();
        },
      },
    });
    router.replace('/app/settings/scripts');
    router.refresh();
  }

  const history = selected ? (versions[selected.name] ?? []) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
      <nav aria-label="Scripts" className="flex flex-col gap-1">
        {scripts.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => router.replace(`/app/settings/scripts?id=${s.id}`)}
            className={cn(
              'flex min-h-11 flex-col items-start rounded-md px-3 py-2 text-left hover:bg-surface-sunken',
              s.id === selectedId && !isNew && 'bg-primary-subtle text-primary',
            )}
          >
            <span className="text-ui font-medium">{s.name}</span>
            <span className="text-caption text-fg-muted">
              v{s.version} · {s.queueCount} {s.queueCount === 1 ? 'queue' : 'queues'}
            </span>
          </button>
        ))}
        {canEdit ? (
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => {
              setIsNew(true);
              setName('');
              setContent(BLANK);
              setErrors({});
            }}
          >
            <Plus aria-hidden /> New script
          </Button>
        ) : null}
      </nav>

      {!isNew && !selected ? (
        <EmptyState title="Pick a script" description="Choose a script on the left, or create one for a calling campaign." />
      ) : (
        <div className="flex min-w-0 flex-col gap-4" data-testid="script-editor">
          <Field id="script-name" label="Script name" error={errors.name}>
            <Input id="script-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} placeholder="For example, Rental enquiry callback" />
          </Field>

          <section aria-labelledby="sections-h" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="sections-h" className="text-h5 font-semibold">Sections</h2>
              {canEdit ? (
                <Button size="sm" variant="ghost" onClick={() => update((c) => ({ ...c, sections: [...c.sections, { title: '', body: '' }] }))}>
                  <Plus aria-hidden /> Add section
                </Button>
              ) : null}
            </div>
            {content.sections.map((s, i) => (
              <div key={i} className="rounded-lg border border-line bg-surface p-3">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`Section ${i + 1} title`}
                    value={s.title}
                    disabled={!canEdit}
                    onChange={(e) => update((c) => { c.sections[i]!.title = e.target.value; return c; })}
                    placeholder="Section title"
                  />
                  {canEdit ? (
                    <>
                      <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => update((c) => { const [x] = c.sections.splice(i, 1); c.sections.splice(i - 1, 0, x!); return c; })}><ArrowUp aria-hidden /></Button>
                      <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === content.sections.length - 1} onClick={() => update((c) => { const [x] = c.sections.splice(i, 1); c.sections.splice(i + 1, 0, x!); return c; })}><ArrowDown aria-hidden /></Button>
                      <Button size="icon" variant="ghost" aria-label="Remove section" disabled={content.sections.length === 1} onClick={() => update((c) => { c.sections.splice(i, 1); return c; })}><Trash2 aria-hidden /></Button>
                    </>
                  ) : null}
                </div>
                <Textarea
                  ref={(el) => { bodyRefs.current[i] = el; }}
                  aria-label={`Section ${i + 1} text`}
                  className="mt-2 min-h-24"
                  value={s.body}
                  disabled={!canEdit}
                  onFocus={() => setFocusSection(i)}
                  onChange={(e) => update((c) => { c.sections[i]!.body = e.target.value; return c; })}
                />
              </div>
            ))}
            {errors.content?.length ? <p role="alert" className="text-ui-sm text-danger-text">{errors.content[0]}</p> : null}
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-fg-muted">Insert into the selected section:</span>
                {SCRIPT_VARIABLES.map((v) => (
                  <button key={v.key} type="button" className="rounded-full border border-line px-2.5 py-1 text-caption hover:bg-surface-sunken" onClick={() => insertVar(v.key)}>
                    {v.label}
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <section aria-labelledby="obj-h" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 id="obj-h" className="text-h5 font-semibold">Objection replies</h2>
              {canEdit ? (
                <Button size="sm" variant="ghost" onClick={() => update((c) => ({ ...c, objections: [...c.objections, { trigger: '', reply: '' }] }))}>
                  <Plus aria-hidden /> Add reply
                </Button>
              ) : null}
            </div>
            {content.objections.length === 0 ? <p className="text-ui-sm text-fg-muted">No replies yet. Add the common pushbacks, like &ldquo;budget is too high&rdquo; or &ldquo;just browsing&rdquo;.</p> : null}
            {content.objections.map((o, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-line p-3 md:grid-cols-[14rem_1fr_auto]">
                <Input aria-label={`Objection ${i + 1}`} placeholder="Lead says..." value={o.trigger} disabled={!canEdit} onChange={(e) => update((c) => { c.objections[i]!.trigger = e.target.value; return c; })} />
                <Textarea aria-label={`Reply ${i + 1}`} placeholder="You reply..." value={o.reply} disabled={!canEdit} onChange={(e) => update((c) => { c.objections[i]!.reply = e.target.value; return c; })} />
                {canEdit ? <Button size="icon" variant="ghost" aria-label="Remove reply" onClick={() => update((c) => { c.objections.splice(i, 1); return c; })}><Trash2 aria-hidden /></Button> : null}
              </div>
            ))}
          </section>

          <section aria-labelledby="qf-h">
            <h2 id="qf-h" className="text-h5 font-semibold">Quick fields on the call screen</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK_FIELDS.map((f) => {
                const on = content.quickFields.includes(f.key);
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={on}
                    disabled={!canEdit}
                    onClick={() => update((c) => ({ ...c, quickFields: on ? c.quickFields.filter((k) => k !== f.key) : [...c.quickFields, f.key] }))}
                    className={cn('min-h-11 rounded-full border px-3 text-ui-sm', on ? 'border-primary bg-primary-subtle text-primary' : 'border-line')}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </section>

          {canEdit ? (
            <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-line bg-surface py-3">
              <span className="text-ui-sm text-fg-muted">{dirty ? 'Unsaved changes. Saving creates a new version.' : 'All changes saved.'}</span>
              <div className="flex gap-2">
                {selected && !isNew ? <Button variant="ghost" onClick={onArchive}>Archive</Button> : null}
                <Button onClick={onSave} disabled={!dirty || saving} data-testid="save-script">{saving ? 'Saving' : 'Save new version'}</Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <aside className="flex flex-col gap-4" aria-label="Preview and history">
        <div className="rounded-lg border border-line bg-surface p-4">
          <h2 className="text-h5 font-semibold">Preview</h2>
          <p className="text-caption text-fg-muted">With sample lead details</p>
          <div className="mt-3 flex flex-col gap-3">
            {content.sections.map((s, i) => (
              <div key={i}>
                <p className="text-ui-sm font-semibold">{s.title || `Section ${i + 1}`}</p>
                <p className="whitespace-pre-wrap text-ui-sm">{renderScript(s.body, vars)}</p>
              </div>
            ))}
          </div>
        </div>
        {history.length ? (
          <div className="rounded-lg border border-line bg-surface p-4">
            <h2 className="flex items-center gap-2 text-h5 font-semibold"><History aria-hidden className="size-4" /> Versions</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {history.map((v) => (
                <li key={v.id} className="flex min-h-11 items-center justify-between gap-2">
                  <span className="text-ui-sm">
                    v{v.version} <span className="text-fg-muted">{formatDate(v.updatedAt)}, {formatTime(v.updatedAt)}</span>
                  </span>
                  {v.isActive ? <Badge>Live</Badge> : canEdit ? <Button size="sm" variant="ghost" onClick={() => onRestore(v)}>Restore</Button> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
