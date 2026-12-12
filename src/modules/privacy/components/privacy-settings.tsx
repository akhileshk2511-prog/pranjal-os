'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Download, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatRelative } from '@/lib/format';
import { Field, NativeSelect } from '@/modules/admin/components/form-bits';
import { BackToSettings, SettingsBody } from '@/modules/admin/components/settings-ui';
import { approveErasure, completePrivacyRequest, createPrivacyRequest, rejectPrivacyRequest } from '../actions';
import { findContactsForPrivacy, type ContactHit } from '../lookup';
import type { ConsentEvent, ConsentSummaryRow, PrivacyRequestRow } from '../service';

const KIND_LABEL: Record<string, string> = {
  access: 'Summary of data',
  export: 'Copy of data',
  correction: 'Correction',
  erasure: 'Erasure',
  withdraw_consent: 'Withdraw consent',
};
const PURPOSE_LABEL: Record<string, string> = {
  data_processing: 'Handling the enquiry',
  marketing: 'Marketing',
  transactional: 'Service messages',
  calls: 'Calls',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'Email',
  ads_matching: 'Ad audiences',
};
const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { open: 'warning', in_progress: 'warning', completed: 'success', rejected: 'neutral' };

export interface PrivacySettingsProps {
  requests: PrivacyRequestRow[];
  summary: ConsentSummaryRow[];
  events: ConsentEvent[];
  canLog: boolean;
  canApprove: boolean;
  dueDays: number;
  retention: { months: number; autoErase: boolean };
}

export function PrivacySettings({ requests, summary, events, canLog, canApprove, dueDays, retention }: PrivacySettingsProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [hits, setHits] = React.useState<ContactHit[]>([]);
  const [picked, setPicked] = React.useState<ContactHit | null>(null);
  const [kind, setKind] = React.useState('export');
  const [notes, setNotes] = React.useState('');
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (picked || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => void findContactsForPrivacy(q).then((h) => live && setHits(h)), 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, picked]);

  const reset = () => {
    setQ('');
    setPicked(null);
    setHits([]);
    setKind('export');
    setNotes('');
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!picked) return void toast.error('Pick the person first');
    start(async () => {
      const res = await createPrivacyRequest({ contactId: picked.id, kind: kind as 'export', notes: notes || undefined });
      if (!res.ok) return void toast.error(res.error);
      toast.success(kind === 'erasure' ? 'Erasure logged. A director must approve it.' : 'Request logged');
      setOpen(false);
      reset();
      router.refresh();
    });
  };

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? 'Something went wrong');
      toast.success(done);
      router.refresh();
    });

  const add = canLog ? (
    <Button onClick={() => setOpen(true)} data-testid="privacy-new">
      <Plus aria-hidden /> Log a request
    </Button>
  ) : null;

  return (
    <>
      <BackToSettings />
      <PageHeader title="Privacy and consent" description={`Data requests from customers under the DPDP Act, consent records and retention. Requests are due ${dueDays} days after they are logged.`} actions={add} />
      <SettingsBody>
        <section aria-labelledby="req-h">
          <h2 id="req-h" className="mb-2 font-display text-h4 font-bold text-fg">Requests</h2>
          {requests.length === 0 ? (
            <EmptyState title="No requests yet" description="When someone asks for their data, a correction or erasure, log it here so it is tracked to a deadline." action={add ?? undefined} />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface" data-testid="privacy-requests">
              {requests.map((r) => {
                const isOpen = r.status === 'open' || r.status === 'in_progress';
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="privacy-row" data-kind={r.kind} data-status={r.status}>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-fg">
                        {KIND_LABEL[r.kind] ?? r.kind} · {r.contactName ?? 'Unknown contact'}
                      </p>
                      <p className="text-ui-sm text-fg-muted" suppressHydrationWarning>
                        Logged {formatRelative(r.createdAt)}
                        {r.dueAt && isOpen ? ` · due ${formatDate(r.dueAt)}` : ''}
                        {r.completedAt ? ` · closed ${formatDate(r.completedAt)}` : ''}
                        {r.kind === 'erasure' && r.approval === 'pending' ? ' · waiting for approval' : ''}
                      </p>
                    </div>
                    {r.overdue ? <Badge variant="danger">Overdue</Badge> : null}
                    <Badge variant={STATUS_VARIANT[r.status] ?? 'neutral'}>{r.status === 'in_progress' ? 'In progress' : r.status[0]!.toUpperCase() + r.status.slice(1)}</Badge>
                    {(r.kind === 'export' || r.kind === 'access') && r.contactId && canLog ? (
                      <Button size="sm" variant="secondary" asChild>
                        <a href={`/app/settings/privacy/export/${r.id}`} data-testid="privacy-download">
                          <Download aria-hidden /> Download data
                        </a>
                      </Button>
                    ) : null}
                    {isOpen && r.kind === 'erasure' && canApprove ? (
                      <Button size="sm" disabled={pending} onClick={() => run(() => approveErasure({ id: r.id }), 'Approved. The contact is anonymised.')} data-testid="privacy-approve">
                        Approve erasure
                      </Button>
                    ) : null}
                    {isOpen && r.kind !== 'erasure' && canLog ? (
                      <Button size="sm" disabled={pending} onClick={() => run(() => completePrivacyRequest({ id: r.id }), 'Marked as done')} data-testid="privacy-complete">
                        Mark done
                      </Button>
                    ) : null}
                    {isOpen && canLog && (r.kind !== 'erasure' || canApprove) ? (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => rejectPrivacyRequest({ id: r.id, reason: 'Could not verify the person making the request' }), 'Turned down')}>
                        Turn down
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-8" aria-labelledby="consent-h">
          <h2 id="consent-h" className="mb-2 font-display text-h4 font-bold text-fg">Consent today</h2>
          <p className="mb-3 text-ui text-fg-muted">Latest choice per person and purpose. Records are never edited; a withdrawal is a new record.</p>
          <div className="overflow-x-auto rounded-md border border-border bg-surface">
            <table className="w-full text-ui" data-testid="consent-summary">
              <thead className="text-left text-ui-sm text-fg-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Purpose</th>
                  <th className="px-4 py-2 text-right font-medium">Given</th>
                  <th className="px-4 py-2 text-right font-medium">Withdrawn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary.map((s) => (
                  <tr key={s.purpose}>
                    <td className="px-4 py-2">{PURPOSE_LABEL[s.purpose] ?? s.purpose}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{s.granted.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{s.withdrawn.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {events.length ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-ui text-fg-muted">Latest consent records</summary>
              <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface text-ui-sm">
                {events.map((e, i) => (
                  <li key={i} className="flex flex-wrap gap-2 px-4 py-2" suppressHydrationWarning>
                    <span className="font-medium text-fg">{e.contactName}</span>
                    <span>{e.status === 'granted' ? 'gave' : 'withdrew'} {PURPOSE_LABEL[e.purpose] ?? e.purpose}</span>
                    <span className="text-fg-muted">via {e.source.replace(/_/g, ' ')} · {formatRelative(e.at)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>

        <section className="mt-8" aria-labelledby="ret-h">
          <h2 id="ret-h" className="mb-2 font-display text-h4 font-bold text-fg">Retention</h2>
          <p className="text-ui text-fg-muted" data-testid="retention-note">
            People with no activity for {retention.months} months, and no booking, lease or property with us, are{' '}
            {retention.autoErase ? 'anonymised automatically each night.' : 'counted each night for review. Automatic erasure is off.'} Bookings, invoices and payments are kept as tax and accounting law requires.
          </p>
        </section>
      </SettingsBody>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Log a data request</DialogTitle>
              <DialogDescription>Check it is really the person before you act: reply from the number or email we have on file.</DialogDescription>
            </DialogHeader>
            <Field id="privacy-person" label="Person">
              {picked ? (
                <div className="flex items-center justify-between rounded-sm border border-border px-3 py-2 text-ui">
                  <span data-testid="privacy-picked">
                    {picked.name} {picked.phone ? `· ${picked.phone}` : ''} {picked.leadCode ? `· ${picked.leadCode}` : ''}
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>Change</Button>
                </div>
              ) : (
                <>
                  <Input id="privacy-person" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile or lead code" autoComplete="off" autoFocus />
                  {hits.length && !picked && q.trim().length >= 2 ? (
                    <ul className="mt-1 divide-y divide-border rounded-sm border border-border bg-surface" role="listbox" data-testid="privacy-hits">
                      {hits.map((h) => (
                        <li key={h.id}>
                          <button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left text-ui hover:bg-surface-2" onClick={() => setPicked(h)}>
                            {h.name} <span className="text-fg-muted">{[h.phone, h.leadCode].filter(Boolean).join(' · ')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </Field>
            <Field id="privacy-kind" label="They are asking for">
              <NativeSelect id="privacy-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.entries(KIND_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="privacy-notes" label="Notes" hint="How they asked and how you checked it was them">
              <Textarea id="privacy-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={pending || !picked} data-testid="privacy-submit">Log request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
