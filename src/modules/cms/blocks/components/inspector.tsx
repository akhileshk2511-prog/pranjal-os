'use client';
// Settings panel for the selected block: one control per field in the block's registry entry.
import * as React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { BLOCKS, isSafeHref, type Block, type FieldDef } from '../registry';

const selectCls = 'h-9 w-full rounded-md border border-border bg-surface px-2 text-ui';

export interface FormOption {
  key: string;
  name: string;
}

function ListEditor({ field, value, onChange }: { field: Extract<FieldDef, { kind: 'list' }>; value: Record<string, string>[]; onChange: (v: Record<string, string>[]) => void }) {
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-3">
      {value.map((item, i) => (
        <div key={i} className="rounded-md border border-border p-2.5" data-testid="list-item">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-caption font-medium text-fg-muted">
              {field.itemLabel[0]!.toUpperCase() + field.itemLabel.slice(1)} {i + 1}
            </span>
            <div className="flex gap-0.5">
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp aria-hidden /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === value.length - 1}><ArrowDown aria-hidden /></Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${field.itemLabel} ${i + 1}`} onClick={() => onChange(value.filter((_, k) => k !== i))}><Trash2 aria-hidden /></Button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {field.fields.map((f) => {
              const id = `li-${field.key}-${i}-${f.key}`;
              const set = (v: string) => onChange(value.map((it, k) => (k === i ? { ...it, [f.key]: v } : it)));
              return (
                <div key={f.key} className="flex flex-col gap-1">
                  <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                  {f.kind === 'textarea' ? (
                    <Textarea id={id} rows={3} value={item[f.key] ?? ''} onChange={(e) => set(e.target.value)} />
                  ) : (
                    <Input id={id} value={item[f.key] ?? ''} onChange={(e) => set(e.target.value)} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {value.length < field.max ? (
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...value, Object.fromEntries(field.fields.map((f) => [f.key, '']))])}>
          <Plus aria-hidden /> Add {field.itemLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function Inspector({ block, forms, onChange }: { block: Block; forms: FormOption[]; onChange: (props: Record<string, unknown>) => void }) {
  const def = BLOCKS[block.type];
  const p = block.props;
  const set = (k: string, v: unknown) => onChange({ ...p, [k]: v });
  return (
    <div className="flex flex-col gap-4" data-testid="inspector">
      <div>
        <h2 className="text-ui font-semibold">{def.label}</h2>
        <p className="text-ui-sm text-fg-muted">{def.description}</p>
      </div>
      {def.fields.map((f) => {
        const id = `f-${block.id}-${f.key}`;
        const val = p[f.key];
        switch (f.kind) {
          case 'boolean':
            return (
              <div key={f.key} className="flex items-center justify-between gap-3">
                <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                <Switch id={id} checked={Boolean(val)} onCheckedChange={(c) => set(f.key, c)} />
              </div>
            );
          case 'select':
            return (
              <div key={f.key} className="flex flex-col gap-1">
                <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                <select id={id} className={selectCls} value={String(val ?? '')} onChange={(e) => set(f.key, e.target.value)}>
                  {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            );
          case 'number':
            return (
              <div key={f.key} className="flex flex-col gap-1">
                <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                <Input id={id} type="number" min={f.min} max={f.max} value={Number(val ?? f.min)} onChange={(e) => set(f.key, Math.min(f.max, Math.max(f.min, Number(e.target.value) || f.min)))} />
              </div>
            );
          case 'form':
            return (
              <div key={f.key} className="flex flex-col gap-1">
                <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                <select id={id} className={selectCls} value={String(val ?? '')} onChange={(e) => set(f.key, e.target.value)}>
                  <option value="">Pick a form</option>
                  {forms.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
                </select>
                <p className="text-caption text-fg-muted">Build forms under Website, Forms.</p>
              </div>
            );
          case 'list':
            return (
              <div key={f.key} className="flex flex-col gap-1.5">
                <span className="text-ui-sm font-medium">{f.label}</span>
                <ListEditor field={f} value={Array.isArray(val) ? (val as Record<string, string>[]) : []} onChange={(v) => set(f.key, v)} />
              </div>
            );
          default: {
            const str = typeof val === 'string' ? val : '';
            const bad = f.kind === 'url' && str && !isSafeHref(str);
            return (
              <div key={f.key} className="flex flex-col gap-1">
                <Label htmlFor={id} className="text-ui-sm">{f.label}</Label>
                {f.kind === 'textarea' || f.kind === 'markdown' ? (
                  <Textarea id={id} rows={f.kind === 'markdown' ? 10 : 3} value={str} maxLength={f.max} onChange={(e) => set(f.key, e.target.value)} className={f.kind === 'markdown' ? 'font-mono text-ui-sm' : undefined} />
                ) : (
                  <Input id={id} value={str} maxLength={f.max ?? 300} placeholder={f.kind === 'url' || f.kind === 'text' ? f.placeholder : undefined} onChange={(e) => set(f.key, e.target.value)} aria-invalid={bad || undefined} />
                )}
                {bad ? <p className="text-caption text-danger-text">Use a site path like /rent, or an https:// link</p> : null}
                {'help' in f && f.help ? <p className="text-caption text-fg-muted">{f.help}</p> : null}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
