'use client';
// Small shared client pieces for the property operations screens (inspections, keys, maintenance).
import * as React from 'react';
import { cn } from '@/lib/utils';

export const fieldCls =
  'h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring max-md:h-11';

export function Field({ label, children, hint, htmlFor }: { label: string; children: React.ReactNode; hint?: string; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-ui-sm font-medium text-fg">
        {label}
      </label>
      {children}
      {hint ? <span className="text-caption text-fg-muted">{hint}</span> : null}
    </div>
  );
}

export interface PropertyChoice {
  id: string;
  label: string;
  leaseId: string | null;
  leaseCode: string | null;
}

/** Filterable property picker. Plain select under a filter box: fast with a few hundred options and works on phones. */
export function PropertyPicker({
  options,
  value,
  onChange,
  id = 'property',
}: {
  options: PropertyChoice[];
  value: string;
  onChange: (id: string) => void;
  id?: string;
}) {
  const [q, setQ] = React.useState('');
  const shown = React.useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? options.filter((o) => o.label.toLowerCase().includes(t) || (o.leaseCode ?? '').toLowerCase().includes(t)) : options;
    return list.slice(0, 150);
  }, [q, options]);
  return (
    <div className="flex flex-col gap-1.5">
      <input className={fieldCls} placeholder="Filter by building, BHK or lease code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter properties" />
      <select id={id} className={cn(fieldCls, 'h-auto py-1')} size={5} value={value} onChange={(e) => onChange(e.target.value)} data-testid="property-picker">
        {shown.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
            {o.leaseCode ? `  (${o.leaseCode})` : ''}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Opens the camera on phones, the file picker on desktop. */
export function PhotoButton({ onFiles, disabled, label = 'Photo', testId }: { onFiles: (files: File[]) => void; disabled?: boolean; label?: string; testId?: string }) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        className="press rounded-sm border border-border px-2 py-1 text-ui-sm text-fg hover:bg-neutral-50 disabled:opacity-50"
      >
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        hidden
        data-testid={testId}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

export async function uploadPhotos(fields: Record<string, string>, files: File[]): Promise<{ ok: true; photos: { mediaId: string; url: string }[]; errors: string[] } | { ok: false; error: string }> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  for (const f of files) fd.append('files', f);
  try {
    const res = await fetch('/api/inspections/photos', { method: 'POST', body: fd });
    const json = (await res.json()) as { photos?: { mediaId: string; url: string }[]; errors?: string[]; error?: string };
    if (!res.ok || !json.photos) return { ok: false, error: json.error ?? 'Upload failed' };
    return { ok: true, photos: json.photos, errors: json.errors ?? [] };
  } catch {
    return { ok: false, error: 'Upload failed. Check your connection and try again.' };
  }
}
