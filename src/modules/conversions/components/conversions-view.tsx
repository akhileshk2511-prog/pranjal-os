'use client';
// Delivery log of offline conversions, with retry and a manual send for one lead.
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, formatINR, formatTime } from '@/lib/format';
import { NativeSelect, StatusBadge, useRun } from '@/modules/bookings/components/bits';
import { retryConversion, sendLeadConversion } from '../actions';
import type { ConversionRow } from '../queries';
import { CONVERSION_EVENTS, isConversionEvent, type ConversionEvent } from '../rules';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';
const STATUS_TEXT: Record<ConversionRow['status'], string> = { pending: 'pending', sent: 'sent', failed: 'failed', skipped_no_consent: 'No consent' };

export function ConversionsView({ rows, canRetry, canSend }: { rows: ConversionRow[]; canRetry: boolean; canSend: boolean }) {
  const { run, pending } = useRun();
  const [leadCode, setLeadCode] = React.useState('');
  const [event, setEvent] = React.useState<ConversionEvent>('lead_qualified');
  const [platform, setPlatform] = React.useState<'auto' | 'meta' | 'google'>('auto');
  return (
    <div className="grid gap-4">
      {canSend ? (
        <form
          className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-4"
          data-testid="send-conversion"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => sendLeadConversion({ leadCode, event, platforms: platform === 'auto' ? undefined : [platform] }), (d) => `${d.pending.length} queued${d.skipped ? `, ${d.skipped} held back for consent` : ''}${d.duplicates ? `, ${d.duplicates} already sent` : ''}`, () => setLeadCode(''));
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="cv-lead">Lead code</Label>
            <Input id="cv-lead" placeholder="L-10421" value={leadCode} onChange={(e) => setLeadCode(e.target.value)} required />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cv-event">Milestone</Label>
            <NativeSelect id="cv-event" value={event} onChange={(e) => isConversionEvent(e.target.value) && setEvent(e.target.value)}>
              {(Object.keys(CONVERSION_EVENTS) as ConversionEvent[]).map((k) => <option key={k} value={k}>{CONVERSION_EVENTS[k].label}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cv-platform">Send to</Label>
            <NativeSelect id="cv-platform" value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)}>
              <option value="auto">Where the lead came from</option>
              <option value="meta">Meta only</option>
              <option value="google">Google only</option>
            </NativeSelect>
          </div>
          <div className="flex items-end"><Button size="sm" type="submit" disabled={pending}>Send milestone</Button></div>
        </form>
      ) : null}
      {!rows.length ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No conversions yet. They are sent when a site visit is done or a booking is confirmed.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-ui" data-testid="conversions-table">
            <thead>
              <tr className="border-b border-border">
                <th className={th}>When</th>
                <th className={th}>Platform</th>
                <th className={th}>Milestone</th>
                <th className={th}>Lead</th>
                <th className={`${th} text-right`}>Value</th>
                <th className={th}>Event id</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60" data-lead={r.leadCode} data-event={r.eventName}>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(r.eventTime)} {formatTime(r.eventTime)}</td>
                  <td className={td}>{r.platform === 'meta' ? 'Meta CAPI' : 'Google Ads'}</td>
                  <td className={td}>{isConversionEvent(r.eventName) ? CONVERSION_EVENTS[r.eventName].label : r.eventName}</td>
                  <td className={td}><a className="text-primary hover:underline" href={`/app/leads/${r.leadCode}`}>{r.leadCode}</a></td>
                  <td className={`${td} text-right tabular-nums`}>{r.valuePaise ? formatINR(r.valuePaise) : ''}</td>
                  <td className={`${td} font-mono text-ui-sm text-fg-muted`}>{r.externalEventId}</td>
                  <td className={td}>
                    {r.status === 'skipped_no_consent' ? <Badge variant="neutral" data-status={r.status}>{STATUS_TEXT[r.status]}</Badge> : <StatusBadge status={r.status} />}
                    {r.mode === 'mock' ? <span className="ml-1 text-ui-sm text-fg-muted">test mode</span> : null}
                    {r.error ? <div className="text-ui-sm text-fg-muted">{r.error}</div> : null}
                  </td>
                  <td className={td}>{canRetry && r.status === 'failed' ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => retryConversion({ id: r.id }), 'Queued again')}>Retry</Button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
