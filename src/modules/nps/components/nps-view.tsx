'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate } from '@/lib/format';
import { useRun } from '@/modules/bookings/components/bits';
import { sendNpsSurvey, sendNpsToRecentVisits } from '../actions';
import type { NpsResponseRow } from '../queries';
import { bucketOf } from '../score';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';
const TONE = { promoter: 'text-success-text', passive: 'text-fg-muted', detractor: 'text-danger-text' } as const;

export function NpsView({ rows, canSend }: { rows: NpsResponseRow[]; canSend: boolean }) {
  const { run, pending } = useRun();
  const [leadCode, setLeadCode] = React.useState('');
  return (
    <div className="grid gap-4">
      {canSend ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3">
          <form
            className="flex flex-wrap items-end gap-2"
            data-testid="nps-send"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => sendNpsSurvey({ leadCode }), (d) => `Survey sent on ${d.channel === 'whatsapp' ? 'WhatsApp' : 'email'}`, () => setLeadCode(''));
            }}
          >
            <div className="grid gap-1">
              <Label htmlFor="nps-lead">Lead code</Label>
              <Input id="nps-lead" placeholder="L-10421" value={leadCode} onChange={(e) => setLeadCode(e.target.value)} required className="w-40" />
            </div>
            <Button size="sm" type="submit" disabled={pending}>Send survey</Button>
          </form>
          <Button size="sm" variant="secondary" className="ml-auto" disabled={pending} data-testid="nps-recent"
            onClick={() => run(() => sendNpsToRecentVisits({}), (d) => `Sent to ${d.sent} people who visited this week${Object.keys(d.skipped).length ? `; ${Object.values(d.skipped).reduce((a, b) => a + b, 0)} skipped` : ''}`)}>
            Ask this week&apos;s visitors
          </Button>
          <p className="basis-full text-ui-sm text-fg-muted">Surveys go on WhatsApp, or email when WhatsApp is not possible. Nobody is asked twice in 30 days.</p>
        </div>
      ) : null}
      {!rows.length ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No surveys in the last 90 days.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-ui" data-testid="nps-table">
            <thead>
              <tr className="border-b border-border">
                <th className={th}>Client</th>
                <th className={th}>Lead</th>
                <th className={th}>Sent</th>
                <th className={`${th} text-right`}>Score</th>
                <th className={th}>Comment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60">
                  <td className={td}>{r.contactName}</td>
                  <td className={td}>{r.leadCode ? <a className="text-primary hover:underline" href={`/app/leads/${r.leadCode}`}>{r.leadCode}</a> : null}</td>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(r.sentAt)}</td>
                  <td className={`${td} text-right font-medium tabular-nums ${r.score == null ? 'text-fg-muted' : TONE[bucketOf(r.score)]}`}>{r.score ?? 'Waiting'}</td>
                  <td className={`${td} max-w-96 text-fg-muted`}>{r.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
