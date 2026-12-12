'use client';
// Room-by-room checklist. Every item starts as good; tap a condition to flag it, add a note and photos.
// Changes save on their own after a short pause. Damaged or missing items need a photo before completing.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { completeInspection, reopenInspection, saveInspection, signInspection } from '../actions';
import {
  capToDeposit, checklistProgress, compareInspections, CONDITION_LABEL, CONDITIONS, KIND_LABEL, STATUS_LABEL,
  type ChecklistItem, type Condition, type MeterReading,
} from '../service';
import type { InspectionDetail } from '../types';
import { fieldCls, PhotoButton, uploadPhotos } from './bits';

const condTone: Record<Condition, string> = {
  good: 'aria-pressed:bg-success/15 aria-pressed:text-success-text aria-pressed:border-success',
  fair: 'aria-pressed:bg-warning/15 aria-pressed:text-warning-text aria-pressed:border-warning',
  damaged: 'aria-pressed:bg-danger/15 aria-pressed:text-danger-text aria-pressed:border-danger',
  missing: 'aria-pressed:bg-danger/15 aria-pressed:text-danger-text aria-pressed:border-danger',
};

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function InspectionEditor({ initial, canEdit }: { initial: InspectionDetail; canEdit: boolean }) {
  const router = useRouter();
  const [items, setItems] = React.useState<ChecklistItem[]>(initial.checklist);
  const [meters, setMeters] = React.useState<MeterReading[]>(initial.meterReadings);
  const [photos, setPhotos] = React.useState<Record<string, string>>(initial.photos);
  const [save, setSave] = React.useState<SaveState>('idle');
  const [uploading, setUploading] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const completed = !!initial.completedAt;
  const editable = canEdit && !completed;
  const timer = React.useRef<number | null>(null);
  const latest = React.useRef({ items, meters });
  React.useEffect(() => {
    latest.current = { items, meters };
  }, [items, meters]);

  const flush = React.useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setSave('saving');
    const res = await saveInspection({ id: initial.id, checklist: latest.current.items, meterReadings: latest.current.meters });
    setSave(res.ok ? 'saved' : 'error');
    if (!res.ok) toast.error(res.error);
    return res.ok;
  }, [initial.id]);

  const schedule = React.useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setSave('saving');
    timer.current = window.setTimeout(() => void flush(), 600);
  }, [flush]);

  React.useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const setItem = (i: number, patch: Partial<ChecklistItem>) => {
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));
    schedule();
  };
  const setMeter = (i: number, reading: number) => {
    setMeters((prev) => prev.map((m, j) => (j === i ? { ...m, reading } : m)));
    schedule();
  };

  const addPhotos = async (key: string, fields: Record<string, string>, files: File[], apply: (ids: string[]) => void) => {
    setUploading(key);
    if (timer.current) await flush(); // the upload route reads the saved list
    const res = await uploadPhotos({ target: 'inspection', inspectionId: initial.id, ...fields }, files);
    setUploading(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    for (const e of res.errors) toast.error(e);
    setPhotos((p) => ({ ...p, ...Object.fromEntries(res.photos.map((x) => [x.mediaId, x.url])) }));
    apply(res.photos.map((x) => x.mediaId));
  };

  const progress = checklistProgress(items);
  const comparison = initial.kind === 'move_out' ? compareInspections(initial.baseline, { checklist: items, meterReadings: meters }) : null;
  const suggested = comparison ? capToDeposit(comparison.suggestedTotalPaise, initial.depositHeldPaise) : 0;
  const [damages, setDamages] = React.useState<string>('');

  const complete = () =>
    start(async () => {
      if (timer.current && !(await flush())) return;
      const rupees = damages.trim() ? Number(damages.replace(/[^\d.]/g, '')) : null;
      const res = await completeInspection({ id: initial.id, damagesPaise: rupees === null || Number.isNaN(rupees) ? null : Math.round(rupees * 100) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Inspection completed');
      router.refresh();
    });
  const sign = (party: 'tenant' | 'landlord') =>
    start(async () => {
      const res = await signInspection({ id: initial.id, party });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`${party === 'tenant' ? 'Tenant' : 'Landlord'} signed`);
        router.refresh();
      }
    });
  const reopen = () =>
    start(async () => {
      const res = await reopenInspection({ id: initial.id });
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });

  const rooms = React.useMemo(() => {
    const m = new Map<string, number[]>();
    items.forEach((it, i) => m.set(it.room, [...(m.get(it.room) ?? []), i]));
    return [...m.entries()];
  }, [items]);

  return (
    <div className="flex flex-col gap-6 pb-28">
      <div className="flex flex-wrap items-center gap-3 text-ui-sm text-fg-muted">
        <Badge variant={completed ? 'success' : 'info'}>{STATUS_LABEL[initial.status]}</Badge>
        <span className="tnum">
          {progress.flagged} of {progress.total} items flagged, {progress.withPhotos} with photos
        </span>
        {editable ? (
          <span aria-live="polite" data-testid="save-state">
            {save === 'saving' ? 'Saving' : save === 'saved' ? 'Saved' : save === 'error' ? 'Not saved' : ''}
          </span>
        ) : null}
        {initial.baseline ? <span>Compared with the move-in of {initial.baseline.completedAt ? formatDate(initial.baseline.completedAt) : 'this lease'}</span> : null}
        {initial.kind === 'move_out' && !initial.baseline ? <span className="text-warning-text">No completed move-in found, so every flagged item counts as new damage.</span> : null}
      </div>

      {rooms.map(([room, idx]) => (
        <section key={room} className="rounded-md border border-border bg-surface" aria-labelledby={`room-${room}`}>
          <h2 id={`room-${room}`} className="border-b border-border px-4 py-2 font-display text-h5 font-semibold">
            {room}
          </h2>
          <ul className="divide-y divide-border">
            {idx.map((i) => {
              const it = items[i]!;
              const ids = it.mediaIds ?? [];
              const needPhoto = (it.condition === 'damaged' || it.condition === 'missing') && !ids.length;
              return (
                <li key={`${it.room}-${it.item}`} className="flex flex-col gap-2 px-4 py-2.5" data-testid={`item-${i}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-40 flex-1 text-ui text-fg">{it.item}</span>
                    <div className="flex gap-1" role="group" aria-label={`Condition of ${it.item}`}>
                      {CONDITIONS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          disabled={!editable}
                          aria-pressed={it.condition === c}
                          onClick={() => setItem(i, { condition: c })}
                          className={cn('press rounded-sm border border-border px-2 py-1 text-ui-sm text-fg-muted disabled:opacity-60 max-md:px-3 max-md:py-2', condTone[c])}
                          data-testid={`cond-${c}`}
                        >
                          {CONDITION_LABEL[c]}
                        </button>
                      ))}
                    </div>
                    {editable ? (
                      <PhotoButton
                        disabled={uploading !== null}
                        label={uploading === `i${i}` ? 'Uploading' : ids.length ? `Photos (${ids.length})` : 'Photo'}
                        testId={`photo-${i}`}
                        onFiles={(files) => void addPhotos(`i${i}`, { index: String(i) }, files, (newIds) => setItems((prev) => prev.map((x, j) => (j === i ? { ...x, mediaIds: [...(x.mediaIds ?? []), ...newIds] } : x))))}
                      />
                    ) : null}
                  </div>
                  {it.condition !== 'good' || it.note ? (
                    <input
                      className={fieldCls}
                      placeholder="What is wrong, and where"
                      value={it.note ?? ''}
                      disabled={!editable}
                      maxLength={500}
                      onChange={(e) => setItem(i, { note: e.target.value })}
                      aria-label={`Note for ${it.item}`}
                    />
                  ) : null}
                  {needPhoto ? <span className="text-caption text-danger-text">Add a photo of this before completing</span> : null}
                  {ids.length ? (
                    <div className="flex flex-wrap gap-2">
                      {ids.map((m) =>
                        photos[m] ? (
                          <a key={m} href={photos[m]} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL, not for the image optimiser */}
                            <img src={photos[m]} alt={`${it.item} photo`} className="size-16 rounded-sm border border-border object-cover" loading="lazy" />
                          </a>
                        ) : null,
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="rounded-md border border-border bg-surface p-4">
        <h2 className="mb-3 font-display text-h5 font-semibold">Meter readings</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {meters.map((m, i) => (
            <div key={m.meter} className="flex flex-col gap-1">
              <label htmlFor={`meter-${i}`} className="text-ui-sm font-medium">
                {m.meter}
              </label>
              <div className="flex gap-2">
                <input
                  id={`meter-${i}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  className={fieldCls}
                  value={Number.isFinite(m.reading) ? m.reading : 0}
                  disabled={!editable}
                  onChange={(e) => setMeter(i, Math.max(0, Number(e.target.value) || 0))}
                />
                {editable ? (
                  <PhotoButton
                    disabled={uploading !== null}
                    label={m.mediaId ? 'Retake' : 'Photo'}
                    onFiles={(files) => void addPhotos(`m${i}`, { meter: m.meter }, files.slice(0, 1), (ids) => setMeters((prev) => prev.map((x, j) => (j === i ? { ...x, mediaId: ids.at(-1) } : x))))}
                  />
                ) : null}
              </div>
              {comparison?.meters[i]?.used !== null && comparison?.meters[i] ? <span className="tnum text-caption text-fg-muted">Used since move-in: {comparison.meters[i].used}</span> : null}
            </div>
          ))}
        </div>
      </section>

      {comparison ? (
        <section className="rounded-md border border-border bg-surface p-4" data-testid="comparison">
          <h2 className="font-display text-h5 font-semibold">Move-in against move-out</h2>
          <p className="mb-3 text-ui-sm text-fg-muted">
            {comparison.differences.length
              ? `${comparison.differences.length} items got worse. Suggested deductions are a starting point; agree the final figure with both sides.`
              : 'Nothing got worse since move-in. The full deposit can go back.'}
          </p>
          {comparison.differences.length ? (
            <table className="w-full text-ui-sm">
              <thead className="text-left text-fg-muted">
                <tr>
                  <th className="py-1 font-medium">Item</th>
                  <th className="py-1 font-medium">Move-in</th>
                  <th className="py-1 font-medium">Move-out</th>
                  <th className="py-1 text-right font-medium">Suggested</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {comparison.differences.map((d) => (
                  <tr key={`${d.room}-${d.item}`}>
                    <td className="py-1.5">
                      {d.room}, {d.item}
                      {d.note ? <div className="text-caption text-fg-muted">{d.note}</div> : null}
                    </td>
                    <td className="py-1.5">{d.before ? CONDITION_LABEL[d.before] : 'Not listed'}</td>
                    <td className="py-1.5">{CONDITION_LABEL[d.after]}</td>
                    <td className="tnum py-1.5 text-right">{formatINR(d.suggestedPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-ui">
            <span>
              Suggested total <strong className="tnum" data-testid="suggested-total">{formatINR(suggested)}</strong>
              {initial.depositHeldPaise !== null ? <span className="text-fg-muted"> of {formatINR(initial.depositHeldPaise)} deposit</span> : null}
            </span>
            {completed ? (
              <span>
                Agreed damages <strong className="tnum" data-testid="agreed-damages">{formatINR(initial.damagesPaise ?? 0)}</strong>
              </span>
            ) : editable ? (
              <label className="flex items-center gap-2">
                Agreed damages ₹
                <input
                  className={cn(fieldCls, 'w-32')}
                  inputMode="numeric"
                  placeholder={String(Math.round(suggested / 100))}
                  value={damages}
                  onChange={(e) => setDamages(e.target.value)}
                  data-testid="damages-input"
                />
              </label>
            ) : null}
          </div>
        </section>
      ) : null}

      {completed ? (
        <section className="rounded-md border border-border bg-surface p-4" data-testid="signoff">
          <h2 className="mb-1 font-display text-h5 font-semibold">Sign-off</h2>
          <p className="mb-3 text-ui-sm text-fg-muted">Each side taps to agree after walking through the report with you, on your phone or theirs.</p>
          <div className="flex flex-wrap gap-3">
            {(['tenant', 'landlord'] as const).map((p) => {
              const at = p === 'tenant' ? initial.signedByTenantAt : initial.signedByLandlordAt;
              return at ? (
                <Badge key={p} variant="success">
                  {p === 'tenant' ? 'Tenant' : 'Landlord'} signed {formatDate(at)}, {formatTime(at)}
                </Badge>
              ) : (
                <Button key={p} variant="secondary" disabled={!canEdit || pending} onClick={() => sign(p)} data-testid={`sign-${p}`}>
                  {p === 'tenant' ? 'Tenant agrees' : 'Landlord agrees'}
                </Button>
              );
            })}
            {canEdit ? (
              <Button variant="ghost" disabled={pending} onClick={reopen}>
                Reopen to edit
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}

      {editable ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur md:left-auto md:right-6 md:bottom-6 md:rounded-md md:border">
          <div className="flex items-center justify-between gap-4">
            <span className="text-ui-sm text-fg-muted">
              {progress.needPhoto ? `${progress.needPhoto} flagged ${progress.needPhoto === 1 ? 'item needs' : 'items need'} a photo` : `${KIND_LABEL[initial.kind]} ready to complete`}
            </span>
            <Button onClick={complete} disabled={pending || progress.needPhoto > 0} data-testid="complete-inspection">
              {pending ? 'Completing' : 'Complete inspection'}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
