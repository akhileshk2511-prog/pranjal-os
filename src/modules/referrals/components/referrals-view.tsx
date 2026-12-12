'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, formatINR } from '@/lib/format';
import { rupeesToPaise, StatusBadge, useRun } from '@/modules/bookings/components/bits';
import { createReferralCode, linkReferral, setReferralReward } from '../actions';
import type { ReferralRow } from '../queries';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';
const REWARD: Record<ReferralRow['reward'], string> = { none: 'Not yet', eligible: 'eligible', paid: 'paid' };

export function ReferralsView({ rows, siteUrl, canCreate, canLink, canReward, clientLeads }: { rows: ReferralRow[]; siteUrl: string; canCreate: boolean; canLink: boolean; canReward: boolean; clientLeads: { contactId: string; label: string }[] }) {
  const { run, pending } = useRun();
  const [contactId, setContactId] = React.useState(clientLeads[0]?.contactId ?? '');
  const [code, setCode] = React.useState('');
  const [leadCode, setLeadCode] = React.useState('');
  const link = (c: string) => `${siteUrl.replace(/\/$/, '')}/r/${c}`;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-2">
        {canCreate ? (
          <form className="grid gap-2 rounded-lg border border-border p-3" data-testid="referral-create" onSubmit={(e) => {
            e.preventDefault();
            run(() => createReferralCode({ contactId }), (d) => `Code ${d.code} ready`, (d) => void navigator.clipboard?.writeText(link(d.code)).catch(() => {}));
          }}>
            <Label htmlFor="rf-contact">Give a referral code to a client</Label>
            <select id="rf-contact" className="h-9 rounded-sm border border-border bg-surface px-3 text-ui" value={contactId} onChange={(e) => setContactId(e.target.value)}>
              {clientLeads.map((c) => <option key={c.contactId} value={c.contactId}>{c.label}</option>)}
            </select>
            <Button size="sm" type="submit" disabled={pending || !contactId}>Create code and copy link</Button>
          </form>
        ) : null}
        {canLink ? (
          <form className="grid gap-2 rounded-lg border border-border p-3" data-testid="referral-link" onSubmit={(e) => {
            e.preventDefault();
            run(() => linkReferral({ code, leadCode }), 'Lead linked to the referrer', () => { setCode(''); setLeadCode(''); });
          }}>
            <span className="text-ui font-medium">Link a new lead to a code</span>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1"><Label htmlFor="rf-code">Code</Label><Input id="rf-code" placeholder="PRIYA-K7QM" value={code} onChange={(e) => setCode(e.target.value)} required /></div>
              <div className="grid gap-1"><Label htmlFor="rf-lead">Lead code</Label><Input id="rf-lead" placeholder="L-10421" value={leadCode} onChange={(e) => setLeadCode(e.target.value)} required /></div>
            </div>
            <Button size="sm" type="submit" disabled={pending}>Link lead</Button>
          </form>
        ) : null}
      </div>
      {!rows.length ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-fg-muted">No referral codes yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-ui" data-testid="referrals-table">
            <thead>
              <tr className="border-b border-border">
                <th className={th}>Code</th>
                <th className={th}>Referrer</th>
                <th className={th}>Referred lead</th>
                <th className={th}>Created</th>
                <th className={th}>Reward</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60" data-code={r.code}>
                  <td className={`${td} font-mono`}>
                    <button type="button" className="hover:underline" title="Copy link" onClick={() => void navigator.clipboard?.writeText(link(r.code.split(':')[0]!)).then(() => toast.success('Link copied'), () => {})}>{r.code.split(':')[0]}</button>
                  </td>
                  <td className={td}>{r.referrer}</td>
                  <td className={td}>{r.referredLeadCode ? <a className="text-primary hover:underline" href={`/app/leads/${r.referredLeadCode}`}>{r.referredName} ({r.referredLeadCode})</a> : <span className="text-fg-muted">Nobody yet</span>}</td>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(r.createdAt)}</td>
                  <td className={td}>
                    {r.reward === 'none' ? <span className="text-fg-muted">{REWARD.none}</span> : <StatusBadge status={r.reward === 'paid' ? 'paid' : 'due'} />}
                    {r.rewardPaise ? <span className="ml-1 tabular-nums">{formatINR(r.rewardPaise)}</span> : null}
                  </td>
                  <td className={td}>
                    {canReward && r.reward === 'eligible' ? (
                      <form className="flex gap-1" onSubmit={(e) => {
                        e.preventDefault();
                        const v = new FormData(e.currentTarget).get('amount');
                        run(() => setReferralReward({ id: r.id, status: 'paid', rewardPaise: rupeesToPaise(String(v ?? '')) }), 'Reward marked paid');
                      }}>
                        <Input name="amount" inputMode="numeric" aria-label="Reward paid in rupees" placeholder="₹" className="w-24" required />
                        <Button size="sm" variant="secondary" type="submit" disabled={pending}>Mark paid</Button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
