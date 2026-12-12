'use client';
// Segment builder: rules on the left, live count and a sample of matching leads on the right (debounced).
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckList, Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { formatCount } from '@/lib/format';
import { deleteSegment, previewSegment, saveSegment } from '../actions';
import {
  BOOL_FIELDS, ENUM_FIELDS, ID_FIELDS, NUMBER_FIELDS, OPTION_LABEL, describeDefinition, fieldLabel, isEnumField, isIdField, isNumberField,
  type SegmentDefinition, type SegmentRule,
} from '../definition';
import type { SegmentOptions } from '../queries';
import type { SampleMember } from '../service';

const ID_SOURCE: Record<keyof typeof ID_FIELDS, keyof SegmentOptions> = { stage: 'stages', source: 'sources', area: 'areas', owner: 'owners', tag: 'tags' };
const ALL_FIELDS = [...Object.keys(ENUM_FIELDS), ...Object.keys(ID_FIELDS), ...Object.keys(NUMBER_FIELDS), ...Object.keys(BOOL_FIELDS)];

function blankRule(field: string): SegmentRule {
  if (isEnumField(field)) return { field, values: [ENUM_FIELDS[field].options[0]] };
  if (isIdField(field)) return { field, ids: [] } as unknown as SegmentRule; // filled before save; empty rules are dropped
  if (isNumberField(field)) return { field, value: field.startsWith('budget') ? 10_000_000 : field.startsWith('score') ? 60 : 30 };
  return { field: field as keyof typeof BOOL_FIELDS, value: true };
}

/** Rules that are still being filled in (no ids picked) are left out of preview and save. */
function usable(d: SegmentDefinition): SegmentDefinition {
  return { match: d.match, rules: d.rules.filter((r) => !('ids' in r) || r.ids.length > 0) };
}

export function SegmentBuilder({ segment, options, canEdit }: { segment: { id: string; name: string; definition: SegmentDefinition; memberCount: number } | null; options: SegmentOptions; canEdit: boolean }) {
  const router = useRouter();
  const [name, setName] = React.useState(segment?.name ?? '');
  const [def, setDef] = React.useState<SegmentDefinition>(segment?.definition ?? { match: 'all', rules: [] });
  const [preview, setPreview] = React.useState<{ contacts: number; leads: number; sample: SampleMember[] } | null>(null);
  const [previewKey, setPreviewKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const [adding, setAdding] = React.useState('');

  const idNames = React.useMemo(() => Object.fromEntries(Object.values(options).flat().map((o) => [o.id, o.name])), [options]);
  const clean = React.useMemo(() => usable(def), [def]);
  const key = JSON.stringify(clean);
  const checking = previewKey !== key;

  React.useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const r = await previewSegment({ definition: JSON.parse(key) as SegmentDefinition });
      if (!live) return;
      setPreviewKey(key);
      if (r.ok) setPreview(r.data);
      else toast.error(r.error);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);

  const setRule = (i: number, r: SegmentRule) => setDef((d) => ({ ...d, rules: d.rules.map((x, j) => (j === i ? r : x)) }));
  const removeRule = (i: number) => setDef((d) => ({ ...d, rules: d.rules.filter((_, j) => j !== i) }));

  const save = async () => {
    setBusy(true);
    const r = await saveSegment({ id: segment?.id, name, definition: clean });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      toast.error(r.error);
      return;
    }
    toast.success(`Saved. ${formatCount(r.data.members)} contacts in it.`);
    if (!segment) router.push(`/app/segments/${r.data.id}`);
    else router.refresh();
  };

  const remove = async () => {
    if (!segment) return;
    const r = await deleteSegment({ id: segment.id });
    if (!r.ok) return void toast.error(r.error);
    toast.success('Segment deleted');
    router.push('/app/segments');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
      <section className="flex flex-col gap-4" aria-label="Rules">
        <Field id="seg-name" label="Name" error={errors.name}>
          <Input id="seg-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hot buyers in Lokhandwala" disabled={!canEdit} />
        </Field>
        <div className="flex items-center gap-2 text-ui">
          <span>Leads that match</span>
          <NativeSelect aria-label="Match" className="w-28" value={def.match} disabled={!canEdit} onChange={(e) => setDef((d) => ({ ...d, match: e.target.value as 'all' | 'any' }))}>
            <option value="all">all</option>
            <option value="any">any</option>
          </NativeSelect>
          <span>of these rules</span>
        </div>
        <ol className="flex flex-col gap-3" data-testid="segment-rules">
          {def.rules.map((r, i) => (
            <li key={i} className="flex flex-col gap-2 rounded-md border border-border p-3" data-testid="segment-rule">
              <div className="flex items-center justify-between">
                <span className="text-ui-sm font-semibold">{fieldLabel(r.field)}</span>
                {canEdit && <Button variant="ghost" size="sm" onClick={() => removeRule(i)} aria-label={`Remove ${fieldLabel(r.field)} rule`}>Remove</Button>}
              </div>
              {'values' in r && (
                <CheckList id={`r-${i}`} disabled={!canEdit} options={ENUM_FIELDS[r.field as keyof typeof ENUM_FIELDS].options.map((o) => ({ id: o, name: OPTION_LABEL[o] ?? o }))} value={r.values} onChange={(v) => setRule(i, { ...r, values: v })} />
              )}
              {'ids' in r && <CheckList id={`r-${i}`} disabled={!canEdit} options={options[ID_SOURCE[r.field as keyof typeof ID_FIELDS]]} value={r.ids} onChange={(v) => setRule(i, { ...r, ids: v })} />}
              {!('values' in r) && !('ids' in r) && typeof r.value === 'number' && (
                <Input aria-label={fieldLabel(r.field)} type="number" min={0} disabled={!canEdit} value={r.value} onChange={(e) => setRule(i, { ...r, value: Math.max(0, Number(e.target.value) || 0) } as SegmentRule)} />
              )}
              {!('values' in r) && !('ids' in r) && typeof r.value === 'boolean' && (
                <NativeSelect aria-label={fieldLabel(r.field)} disabled={!canEdit} value={r.value ? 'yes' : 'no'} onChange={(e) => setRule(i, { ...r, value: e.target.value === 'yes' } as SegmentRule)}>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </NativeSelect>
              )}
            </li>
          ))}
        </ol>
        {canEdit && (
          <div className="flex gap-2">
            <NativeSelect aria-label="Add a rule" value={adding} onChange={(e) => setAdding(e.target.value)} className="w-64" data-testid="add-rule-field">
              <option value="">Add a rule...</option>
              {ALL_FIELDS.map((f) => <option key={f} value={f}>{fieldLabel(f)}</option>)}
            </NativeSelect>
            <Button
              variant="secondary"
              disabled={!adding}
              data-testid="add-rule"
              onClick={() => {
                setDef((d) => ({ ...d, rules: [...d.rules, blankRule(adding)] }));
                setAdding('');
              }}
            >
              Add
            </Button>
          </div>
        )}
        {canEdit && (
          <div className="flex gap-2 border-t border-border pt-4">
            <Button onClick={() => void save()} disabled={busy} data-testid="save-segment">{busy ? 'Saving...' : 'Save segment'}</Button>
            {segment && <Button variant="ghost" className="text-danger-text" onClick={() => void remove()}>Delete</Button>}
          </div>
        )}
      </section>
      <aside className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 lg:sticky lg:top-4 lg:self-start" aria-live="polite">
        <p className="text-caption uppercase tracking-wide text-fg-muted">Matches right now</p>
        <p className="text-h1 font-semibold tabular-nums" data-testid="segment-count">
          {preview ? formatCount(preview.contacts) : '...'} <span className="text-ui font-normal text-fg-muted">contacts</span>
        </p>
        {preview && <p className="text-caption text-fg-muted">{formatCount(preview.leads)} leads{checking ? ', checking...' : ''}</p>}
        <p className="text-ui-sm">{describeDefinition(clean, idNames)}</p>
        <ul className="flex flex-col divide-y divide-border" data-testid="segment-sample">
          {preview?.sample.map((m) => (
            <li key={m.leadId} className="flex items-center gap-2 py-1.5 text-ui-sm">
              <Link href={`/app/leads/${m.code}`} className="truncate hover:text-primary">{m.name}</Link>
              <span className="text-caption text-fg-muted">{m.code}</span>
              <Badge className="ml-auto" variant={m.temperature === 'hot' ? 'danger' : m.temperature === 'warm' ? 'warning' : 'neutral'}>{OPTION_LABEL[m.temperature]}</Badge>
            </li>
          ))}
        </ul>
        {segment && <p className="text-caption text-fg-muted">Use it as a broadcast audience or to start an automation for everyone in it.</p>}
      </aside>
    </div>
  );
}
