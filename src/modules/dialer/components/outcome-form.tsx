'use client';
// Outcome form: opens by itself when a call ends. 1 to 9 pick the outcome, B then 1 to 4 sets a callback,
// Enter saves (Ctrl+Enter inside the notes box). Everything here is local state until save.
import * as React from 'react';
import { Kbd } from '@/components/ui/kbd';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CALLBACK_PRESETS, callbackAt } from '../retry';
import type { DispositionDTO } from '../dispositions';

export interface OutcomeDraft {
  dispositionId: string | null;
  nextStep: string;
  followUpAt: string | null; // ISO
  notes: string;
}

export const emptyOutcome: OutcomeDraft = { dispositionId: null, nextStep: '', followUpAt: null, notes: '' };

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function OutcomeForm({
  dispositions,
  draft,
  onChange,
  callbackArmed,
  onSave,
  saving,
  endLabel,
  stagePicker,
}: {
  dispositions: DispositionDTO[];
  draft: OutcomeDraft;
  onChange: (d: OutcomeDraft) => void;
  callbackArmed: boolean;
  onSave: () => void;
  saving: boolean;
  endLabel: string;
  stagePicker: React.ReactNode;
}) {
  const selected = dispositions.find((d) => d.id === draft.dispositionId) ?? null;
  const needsFollowUp = !!selected?.requiresFollowUp && !draft.followUpAt && selected.category === 'callback';
  return (
    <form
      aria-label="Call outcome"
      data-testid="outcome-form"
      className="flex flex-col gap-4 rounded-md border-2 border-primary bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-h4 font-semibold">Outcome</h2>
        <span className="text-ui text-fg-muted">{endLabel}</span>
      </div>
      <div role="radiogroup" aria-label="Disposition" className="grid grid-cols-1 gap-1 sm:grid-cols-3">
        {dispositions.map((d) => (
          <button
            key={d.id}
            type="button"
            role="radio"
            aria-checked={draft.dispositionId === d.id}
            data-key={d.key}
            onClick={() => onChange({ ...draft, dispositionId: d.id })}
            className={cn(
              'flex items-center gap-2 rounded-sm border px-2 py-1.5 text-left text-ui',
              draft.dispositionId === d.id ? 'border-primary bg-primary text-primary-fg' : 'border-border hover:bg-neutral-50 dark:hover:bg-surface-raised',
            )}
          >
            {d.hotkey ? <Kbd>{d.hotkey}</Kbd> : null}
            <span className="truncate">{d.label}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-ui">
          <span className="text-caption text-fg-muted">Next step</span>
          <input
            value={draft.nextStep}
            onChange={(e) => onChange({ ...draft, nextStep: e.target.value })}
            placeholder="Share 3 listings on WhatsApp"
            className="h-9 rounded-sm border border-border bg-surface px-2 focus-visible:outline-2 focus-visible:outline-ring"
          />
        </label>
        <div className="flex flex-col gap-1 text-ui">
          <span className="text-caption text-fg-muted">
            Follow-up <Kbd>B</Kbd> then <Kbd>1</Kbd> to <Kbd>4</Kbd>
          </span>
          <input
            type="datetime-local"
            aria-label="Follow-up date and time"
            value={toLocalInput(draft.followUpAt)}
            onChange={(e) => onChange({ ...draft, followUpAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
            className="h-9 rounded-sm border border-border bg-surface px-2 focus-visible:outline-2 focus-visible:outline-ring"
          />
          <div className={cn('flex flex-wrap gap-1', callbackArmed && 'rounded-sm outline-2 outline-offset-2 outline-primary')} data-testid="callback-presets">
            {CALLBACK_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => onChange({ ...draft, followUpAt: callbackAt(p.key, new Date()).toISOString() })}
                className="rounded-xs border border-border px-2 py-0.5 text-caption hover:bg-neutral-50 dark:hover:bg-surface-raised"
              >
                <Kbd>{p.hotkey}</Kbd> {p.label}
              </button>
            ))}
          </div>
          {draft.followUpAt ? (
            <p className="text-caption text-fg-muted" data-testid="follow-up-label">
              Callback {formatDate(draft.followUpAt)} at {formatTime(draft.followUpAt)}
            </p>
          ) : null}
        </div>
      </div>

      <label className="flex flex-col gap-1 text-ui">
        <span className="text-caption text-fg-muted">Notes</span>
        <textarea
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSave();
            }
          }}
          rows={2}
          className="rounded-sm border border-border bg-surface px-2 py-1 focus-visible:outline-2 focus-visible:outline-ring"
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-ui">{stagePicker}</div>
        <div className="flex items-center gap-2">
          {needsFollowUp ? <span className="text-caption text-warning-text">Pick a callback time</span> : null}
          <Button type="submit" disabled={!selected || saving || needsFollowUp}>
            Save outcome <Kbd className="ml-1">Enter</Kbd>
          </Button>
        </div>
      </div>
    </form>
  );
}
