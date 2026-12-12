'use client';
// Audience builder shared by broadcasts and email campaigns: open leads by intent and area, or contacts by tag.
import * as React from 'react';
import { CheckList, Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { cn } from '@/lib/utils';
import { DEFAULT_AUDIENCE, type Audience } from '../schema';

export interface AudienceOptions {
  tags: { id: string; name: string; count: number }[];
  microMarkets: { id: string; name: string }[];
  segments?: { id: string; name: string; count: number }[];
}

const INTENTS = [
  { id: 'buy', name: 'Buy' },
  { id: 'rent', name: 'Rent' },
  { id: 'lease', name: 'Lease (commercial)' },
  { id: 'sell', name: 'Sell' },
  { id: 'let_out', name: 'Let out' },
] as const;


export function AudiencePicker({ value, onChange, options }: { value: Audience; onChange: (a: Audience) => void; options: AudienceOptions }) {
  const kinds = [
    { kind: 'leads' as const, label: 'Leads' },
    { kind: 'tag' as const, label: 'Tagged contacts' },
    ...(options.segments?.length ? [{ kind: 'segment' as const, label: 'Segment' }] : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Audience type" className="flex gap-2">
        {kinds.map((k) => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={value.kind === k.kind}
            onClick={() => onChange(k.kind === 'leads' ? DEFAULT_AUDIENCE : k.kind === 'segment' ? { kind: 'segment', segmentId: options.segments![0]!.id } : { kind: 'tag', tagIds: [] })}
            className={cn('rounded-md border px-3 py-1.5 text-ui-sm', value.kind === k.kind ? 'border-primary bg-brand-50 font-semibold dark:bg-brand-800' : 'border-border')}
          >
            {k.label}
          </button>
        ))}
      </div>
      {value.kind === 'leads' ? (
        <>
          <Field id="aud-intent" label="Intent">
            <CheckList id="aud-intent" options={INTENTS.map((i) => ({ id: i.id, name: i.name }))} value={value.intents} onChange={(v) => onChange({ ...value, intents: v as typeof value.intents })} />
          </Field>
          <Field id="aud-mm" label="Areas" hint="Leave empty for every area">
            <CheckList id="aud-mm" options={options.microMarkets} value={value.microMarketIds} onChange={(v) => onChange({ ...value, microMarketIds: v })} />
          </Field>
          <label className="flex items-center gap-2 text-ui-sm">
            <input type="checkbox" className="size-4" checked={value.openOnly} onChange={(e) => onChange({ ...value, openOnly: e.target.checked })} /> Open leads only
          </label>
        </>
      ) : value.kind === 'tag' ? (
        <Field id="aud-tags" label="Tags">
          <CheckList id="aud-tags" options={options.tags.map((t) => ({ id: t.id, name: `${t.name} (${t.count})` }))} value={value.tagIds} onChange={(v) => onChange({ ...value, tagIds: v })} />
        </Field>
      ) : value.kind === 'segment' ? (
        <Field id="aud-segment" label="Segment" hint="Members are worked out again when you send">
          <NativeSelect id="aud-segment" value={value.segmentId} onChange={(e) => onChange({ kind: 'segment', segmentId: e.target.value })}>
            {options.segments?.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.count})</option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
    </div>
  );
}
