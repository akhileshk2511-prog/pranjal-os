'use client';
// Run history rows: who, which automation, where it is now, and every step with its result.
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';

const formatDateTime = (d: string) => `${formatDate(d)}, ${formatTime(d)}`;
import { cancelRun } from '../actions';
import type { RunRow } from '../queries';

const STATUS = {
  running: { label: 'Running', v: 'info' },
  waiting: { label: 'Waiting', v: 'warning' },
  completed: { label: 'Finished', v: 'success' },
  failed: { label: 'Failed', v: 'danger' },
  cancelled: { label: 'Stopped', v: 'neutral' },
} as const;

const SKIP_TEXT: Record<string, string> = {
  opted_out: 'not sent, opted out',
  dnd: 'not sent, on DND',
  no_consent: 'not sent, no consent',
  invalid: 'not sent, no address',
  do_not_contact: 'not sent, do not contact',
  bounced: 'not sent, address bounced',
  template_not_approved: 'not sent, template not approved',
  outside_promotional_hours: 'not sent, outside 9 am to 9 pm',
  sms_not_registered: 'not sent, SMS template not DLT registered',
  no_owner: 'skipped, lead has no owner',
  auto_send_off_no_owner: 'held, no owner to hand it to',
  no_lead: 'skipped, no lead',
};

function outcome(o: Record<string, unknown> | null): string {
  if (!o) return '';
  if (typeof o.skipped === 'string') return SKIP_TEXT[o.skipped] ?? `skipped (${o.skipped.replace(/_/g, ' ')})`;
  if (o.held) return 'task created for the owner to send';
  if (o.messageId) return `sent (${String(o.status)})`;
  if (o.result) return `answer: ${o.result === 'yes' ? 'Yes' : 'No'}`;
  if (o.side) return `side ${String(o.side).toUpperCase()}`;
  if (o.taskId) return 'task created';
  if (o.until) return `until ${formatDateTime(String(o.until))}`;
  if (o.mock) return 'recorded (test mode, not sent)';
  if (o.ownerUserId) return 'assigned';
  if (o.field) return `set to ${String(o.value)}`;
  return '';
}

export function RunList({ runs, showWorkflow, onChanged }: { runs: RunRow[]; showWorkflow?: boolean; onChanged?: () => void }) {
  if (!runs.length) return <p className="text-ui-sm text-fg-muted">No runs yet.</p>;
  return (
    <ul className="flex flex-col gap-2" data-testid="run-list">
      {runs.map((r) => (
        <li key={r.id} className="rounded-md border border-border p-2.5" data-testid="run-row" data-status={r.status}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={STATUS[r.status].v}>{STATUS[r.status].label}</Badge>
            <span className="text-ui-sm font-medium">{r.contactName ?? 'Unknown contact'}</span>
            {r.leadCode && <Link href={`/app/leads/${r.leadCode}`} className="text-caption text-primary hover:underline">{r.leadCode}</Link>}
            {showWorkflow && <Link href={`/app/automations/${r.workflowId}`} className="text-caption text-fg-muted hover:text-primary">{r.workflowName}</Link>}
            <span className="ml-auto text-caption tabular-nums text-fg-muted">{formatDateTime(r.startedAt)}</span>
          </div>
          {r.status === 'waiting' && r.nextWakeAt && <p className="mt-1 text-caption text-fg-muted">Next step at {formatDateTime(r.nextWakeAt)}</p>}
          {r.error && <p className="mt-1 text-caption text-danger-text">{r.error}</p>}
          {r.steps.length > 0 && (
            <ol className="mt-1.5 flex flex-col gap-0.5 border-l-2 border-border pl-2.5 text-caption" data-testid="run-steps">
              {r.steps.map((s, i) => (
                <li key={i} className={s.status === 'failed' ? 'text-danger-text' : 'text-fg'}>
                  {s.label}
                  <span className="text-fg-muted">{outcome(s.output) ? `: ${outcome(s.output)}` : ''}{s.error ? `: ${s.error}` : ''}</span>
                </li>
              ))}
            </ol>
          )}
          {(r.status === 'running' || r.status === 'waiting') && onChanged && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={async () => {
                const res = await cancelRun({ id: r.id });
                if (!res.ok) toast.error(res.error);
                else onChanged();
              }}
            >
              Stop this run
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
