'use client';
// Calling list builder: from lead filters or an uploaded list, TRAI list type, caller ID and callers.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import Papa from 'papaparse';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createQueue } from '../actions';
import type { CreateQueueInput } from '../schema';

export interface BuilderOptions {
  people: { id: string; name: string; role: string }[];
  campaigns: { id: string; name: string }[];
  scripts: { id: string; name: string }[];
  promoCallerId: string | null;
}

const input = 'h-9 w-full rounded-md border border-neutral-200 bg-white px-2 text-sm dark:bg-surface';
const STATUSES = [
  ['new', 'New'],
  ['open', 'Open'],
  ['dormant', 'Dormant'],
  ['lost', 'Lost'],
] as const;

function parseRows(text: string): { name: string; phone: string }[] {
  const parsed = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true });
  const out: { name: string; phone: string }[] = [];
  for (const r of parsed.data) {
    const cells = r.map((c) => c.trim());
    const phoneIdx = cells.findIndex((c) => c.replace(/\D/g, '').length >= 10);
    if (phoneIdx < 0) continue;
    const name = cells.find((c, i) => i !== phoneIdx && c && !/^\+?\d[\d\s-]*$/.test(c)) ?? '';
    out.push({ name: name.slice(0, 120), phone: cells[phoneIdx]!.slice(0, 20) });
  }
  return out;
}

export function QueueBuilder({ options }: { options: BuilderOptions }) {
  const router = useRouter();
  const [kind, setKind] = React.useState<'enquired' | 'cold'>('enquired');
  const [source, setSource] = React.useState<'filter' | 'upload'>('filter');
  const [uses140, setUses140] = React.useState(false);
  const [paste, setPaste] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const rows = React.useMemo(() => (source === 'upload' ? parseRows(paste) : []), [paste, source]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setPaste(await f.text());
  };

  const submit = async (fd: FormData) => {
    setBusy(true);
    setErrors({});
    const statuses = fd.getAll('status').map(String) as ('new' | 'open' | 'dormant' | 'lost')[];
    const days = Number(fd.get('days') || 0);
    const payload: CreateQueueInput = {
      name: String(fd.get('name') ?? ''),
      listKind: kind,
      mode: (fd.get('mode') as 'preview' | 'power' | 'manual') ?? 'preview',
      campaignId: (fd.get('campaignId') as string) || undefined,
      scriptId: (fd.get('scriptId') as string) || undefined,
      uses140Series: kind === 'cold' ? uses140 : false,
      callerIdNumber: (fd.get('callerId') as string) || undefined,
      maxAttempts: Number(fd.get('maxAttempts') || 3),
      memberIds: fd.getAll('member').map(String),
      distribute: fd.get('distribute') === 'on',
      source:
        source === 'upload'
          ? { kind: 'upload', rows }
          : { kind: 'filter', filter: { statuses: statuses.length ? statuses : ['new', 'open'], notContactedOnly: fd.get('notContacted') === 'on', ...(days ? { createdWithinDays: days } : {}), limit: Number(fd.get('limit') || 500) } },
    };
    const res = await createQueue(payload);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      return void toast.error(res.error);
    }
    toast.success(`List created with ${res.data.items.toLocaleString('en-IN')} numbers${res.data.duplicates ? `, ${res.data.duplicates} duplicates dropped` : ''}`);
    router.push(`/app/call-queues/${res.data.id}`);
  };

  return (
    <form action={submit} className="space-y-6" data-testid="queue-builder">
      <section className="grid gap-4 md:grid-cols-2">
        <label className="text-sm">
          List name
          <input name="name" required className={input} placeholder="Andheri West 2 BHK enquiries" />
          {errors.name ? <span className="text-xs text-danger-text">{errors.name[0]}</span> : null}
        </label>
        <label className="text-sm">
          Campaign (optional)
          <select name="campaignId" className={input} defaultValue="">
            <option value="">None</option>
            {options.campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <fieldset className="rounded-lg border border-neutral-200 p-4">
        <legend className="px-1 text-sm font-medium">Who are we calling? (TRAI)</legend>
        <div className="grid gap-2 md:grid-cols-2">
          <label className="flex cursor-pointer gap-2 rounded-md border border-neutral-200 p-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
            <input type="radio" name="kind" checked={kind === 'enquired'} onChange={() => setKind('enquired')} />
            <span>
              <strong className="block">People who enquired</strong>
              <span className="text-xs text-fg-muted">Service calls to people who asked us. Normal caller ID, no DND scrub needed.</span>
            </span>
          </label>
          <label className="flex cursor-pointer gap-2 rounded-md border border-neutral-200 p-3 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
            <input type="radio" name="kind" checked={kind === 'cold'} onChange={() => setKind('cold')} data-testid="kind-cold" />
            <span>
              <strong className="block">Cold list (promotional)</strong>
              <span className="text-xs text-fg-muted">Needs a 140-series caller ID and a DND scrub before anyone can dial.</span>
            </span>
          </label>
        </div>
        {kind === 'cold' ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={uses140} onChange={(e) => setUses140(e.target.checked)} /> Use a 140-series number
            </label>
            <label className="text-sm">
              140-series caller ID
              <input name="callerId" className={input} placeholder="140XXXXXXX" defaultValue={options.promoCallerId ?? ''} />
            </label>
          </div>
        ) : null}
      </fieldset>

      <fieldset className="rounded-lg border border-neutral-200 p-4">
        <legend className="px-1 text-sm font-medium">Numbers</legend>
        <div className="mb-3 flex gap-2">
          <Button type="button" size="sm" variant={source === 'filter' ? 'subtle' : 'ghost'} onClick={() => setSource('filter')}>
            From leads
          </Button>
          <Button type="button" size="sm" variant={source === 'upload' ? 'subtle' : 'ghost'} onClick={() => setSource('upload')}>
            Upload or paste
          </Button>
        </div>
        {source === 'filter' ? (
          <div className="grid gap-3 md:grid-cols-3">
            <div className="text-sm">
              Lead status
              <div className="mt-1 flex flex-wrap gap-3">
                {STATUSES.map(([v, l]) => (
                  <label key={v} className="flex items-center gap-1 text-xs">
                    <input type="checkbox" name="status" value={v} defaultChecked={v === 'new' || v === 'open'} /> {l}
                  </label>
                ))}
              </div>
            </div>
            <label className="text-sm">
              Created in the last (days)
              <input name="days" type="number" min={1} className={input} placeholder="Any time" />
            </label>
            <label className="text-sm">
              At most
              <input name="limit" type="number" min={1} max={5000} defaultValue={500} className={input} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="notContacted" /> Only leads never contacted
            </label>
          </div>
        ) : (
          <div className="space-y-2">
            <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => void onFile(e.target.files?.[0])} className="text-sm" />
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} className={`${input} h-auto py-2 font-mono`} placeholder={'Name, phone\nRavi Shah, +91 90000 01234'} data-testid="queue-paste" />
            <p className="text-xs text-fg-muted">{rows.length.toLocaleString('en-IN')} numbers read. Duplicates are dropped when you save.</p>
          </div>
        )}
      </fieldset>

      <fieldset className="rounded-lg border border-neutral-200 p-4">
        <legend className="px-1 text-sm font-medium">Callers and rules</legend>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm">
            Mode
            <select name="mode" className={input} defaultValue="preview">
              <option value="preview">Preview (see the lead, then dial)</option>
              <option value="power">Power (dial the next one automatically)</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label className="text-sm">
            Attempts per number
            <input name="maxAttempts" type="number" min={1} max={10} defaultValue={3} className={input} />
          </label>
          <label className="text-sm">
            Script
            <select name="scriptId" className={input} defaultValue="">
              <option value="">None</option>
              {options.scripts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 grid max-h-48 grid-cols-2 gap-1 overflow-auto md:grid-cols-3">
          {options.people.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="member" value={p.id} defaultChecked={p.role === 'caller'} /> {p.name}
              <span className="text-xs text-fg-muted">{p.role.replace('_', ' ')}</span>
            </label>
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input type="checkbox" name="distribute" defaultChecked /> Split numbers evenly between callers
        </label>
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy} data-testid="queue-create">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Create list
        </Button>
      </div>
    </form>
  );
}
