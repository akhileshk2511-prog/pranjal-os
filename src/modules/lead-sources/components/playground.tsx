'use client';
// Integrations Playground: one button per inbound channel. Each fires a clearly fake sample at our own webhook
// (signed like the real provider) and shows the resulting lead, its source and owner within seconds.
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Copy, Loader2, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fireSample, pollSample, type FireResult, type PlaygroundKind } from '../playground';
import type { EventResult } from '../queries';

const BUTTONS: { kind: PlaygroundKind; label: string; group: string }[] = [
  { kind: '99acres', label: '99acres lead', group: 'Portals' },
  { kind: 'magicbricks', label: 'MagicBricks lead', group: 'Portals' },
  { kind: 'housing', label: 'Housing.com lead', group: 'Portals' },
  { kind: 'nobroker', label: 'NoBroker lead', group: 'Portals' },
  { kind: 'squareyards', label: 'Square Yards lead', group: 'Portals' },
  { kind: 'meta', label: 'Meta lead', group: 'Ads and messaging' },
  { kind: 'google', label: 'Google lead', group: 'Ads and messaging' },
  { kind: 'ctwa', label: 'Click-to-WhatsApp lead', group: 'Ads and messaging' },
  { kind: 'email', label: 'Inbound email lead', group: 'Ads and messaging' },
  { kind: 'call', label: 'Inbound call', group: 'Calls and replies' },
  { kind: 'missed_call', label: 'Missed call', group: 'Calls and replies' },
  { kind: 'whatsapp_reply', label: 'WhatsApp reply', group: 'Calls and replies' },
];

interface Run {
  key: string;
  label: string;
  fire: FireResult;
  events: EventResult[];
  callLead: EventResult['lead'];
  done: boolean;
  elapsedMs: number | null;
}

const terminal = (e: EventResult) => e.status !== 'received' && e.status !== 'unknown';

export function Playground() {
  const [runs, setRuns] = React.useState<Run[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);

  const poll = React.useCallback(async (key: string, fire: FireResult) => {
    const t0 = performance.now();
    const isCall = fire.kind === 'call' || fire.kind === 'missed_call';
    const limit = isCall ? 45_000 : 10_000;
    while (performance.now() - t0 < limit) {
      await new Promise((r) => setTimeout(r, isCall ? 1000 : 300));
      const r = await pollSample({ eventIds: fire.eventIds, phone10: fire.phone10, since: fire.startedAt });
      if (!r.ok) break;
      const done = isCall ? !!r.data.callLead : r.data.events.length > 0 && r.data.events.every(terminal) && r.data.events.every((e) => e.lead || e.status !== 'processed');
      setRuns((rs) => rs.map((x) => (x.key === key ? { ...x, events: r.data.events, callLead: r.data.callLead, done, elapsedMs: done ? Math.round(performance.now() - t0) : null } : x)));
      if (done) return;
    }
    setRuns((rs) => rs.map((x) => (x.key === key ? { ...x, done: true } : x)));
  }, []);

  const fire = async (kind: PlaygroundKind, label: string, seed?: number) => {
    setBusy(kind + (seed ?? ''));
    try {
      const r = await fireSample({ kind, seed });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const key = `${kind}-${r.data.seed}-${Date.now()}`;
      const nothingToPoll = r.data.eventIds.length === 0 && kind === 'whatsapp_reply';
      setRuns((rs) => [{ key, label: seed ? `${label} (sent again)` : label, fire: r.data, events: [], callLead: null, done: nothingToPoll, elapsedMs: null }, ...rs].slice(0, 20));
      if (!nothingToPoll) void poll(key, r.data);
    } finally {
      setBusy(null);
    }
  };

  const groups = [...new Set(BUTTONS.map((b) => b.group))];
  return (
    <div className="space-y-6">
      <p className="text-ui-sm text-fg-muted">
        Every button sends a clearly fake sample (+91 90000 6XXXX, example.com) to this app&apos;s own webhook, signed like the real provider.
        Leads go through dedupe, routing and realtime exactly like real ones and are tagged as samples in the webhook log.
      </p>
      {groups.map((g) => (
        <section key={g}>
          <h2 className="mb-2 font-display text-h4 font-semibold">{g}</h2>
          <div className="flex flex-wrap gap-2">
            {BUTTONS.filter((b) => b.group === g).map((b) => (
              <Button key={b.kind} variant="secondary" disabled={busy !== null} onClick={() => fire(b.kind, b.label)} data-testid={`fire-${b.kind}`}>
                {busy === b.kind ? <Loader2 className="animate-spin" /> : <Send />} {b.label}
              </Button>
            ))}
          </div>
        </section>
      ))}
      <section>
        <h2 className="mb-2 font-display text-h4 font-semibold">Results</h2>
        {runs.length === 0 ? <p className="text-ui-sm text-fg-muted">Nothing fired yet.</p> : null}
        <ul className="space-y-2">
          {runs.map((r) => {
            const e = r.events[0];
            const lead = e?.lead ?? r.callLead;
            const status = r.fire.note && !r.fire.eventIds.length && !r.callLead ? (r.done ? 'noted' : 'waiting') : e?.status ?? (r.done ? 'timed out' : 'waiting');
            return (
              <li key={r.key} className="rounded-md border border-border p-3 text-ui-sm" data-testid="playground-result" data-kind={r.fire.kind} data-status={status}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.label}</span>
                  <Badge variant={status === 'processed' ? 'success' : status === 'duplicate' ? 'warning' : status === 'failed' ? 'danger' : 'info'} data-testid="result-status">
                    {!r.done ? <Loader2 className="size-3 animate-spin" /> : null} {status}
                  </Badge>
                  {r.fire.duplicate ? <Badge variant="warning">Duplicate delivery, no new lead</Badge> : null}
                  {r.elapsedMs != null ? <span className="text-fg-muted tabular-nums">{(r.elapsedMs / 1000).toFixed(1)} s</span> : null}
                  {e?.ms != null ? <span className="text-fg-muted tabular-nums">(pipeline {e.ms} ms)</span> : null}
                </div>
                {lead ? (
                  <p className="mt-1" data-testid="result-lead">
                    <Link className="text-primary hover:underline" href={`/app/leads/${lead.id}`} data-testid="result-lead-link">{lead.code}</Link>
                    {' · '}source <span data-testid="result-source">{lead.source}</span>
                    {lead.subSource ? <> · <span data-testid="result-subsource">{lead.subSource}</span></> : null}
                    {' · '}owner <span data-testid="result-owner">{lead.owner ?? 'Unassigned'}</span>
                  </p>
                ) : null}
                {e?.error ? <p className="mt-1 text-danger-text">{e.error}</p> : null}
                {r.fire.note ? <p className="mt-1 text-fg-muted">{r.fire.note}</p> : null}
                {r.fire.eventIds.length && !r.fire.duplicate ? (
                  <Button size="sm" variant="ghost" className="mt-1" disabled={busy !== null} onClick={() => fire(r.fire.kind, r.label, r.fire.seed)} data-testid="fire-duplicate">
                    <Copy /> Send the same delivery again
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
