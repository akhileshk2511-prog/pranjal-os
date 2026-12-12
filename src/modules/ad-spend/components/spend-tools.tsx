'use client';
// Ad spend in: a CSV file, a pull from Meta or Google (mock until live), or one manual line.
import * as React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatINR } from '@/lib/format';
import { CHANNEL_LABEL, SPEND_PLATFORMS, type Channel } from '@/modules/attribution/models';
import { NativeSelect, rupeesToPaise, useRun } from '@/modules/bookings/components/bits';
import { addSpend, importSpendCsv, pullSpendFromPlatforms } from '../actions';

export function SpendTools({ today, campaigns }: { today: string; campaigns: { id: string; name: string }[] }) {
  const { run, pending } = useRun();
  const [platform, setPlatform] = React.useState<(typeof SPEND_PLATFORMS)[number]>('meta');
  const [campaignId, setCampaignId] = React.useState('');
  const [date, setDate] = React.useState(today);
  const [amount, setAmount] = React.useState('');
  const fileRef = React.useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) {
      toast.error('Please keep the file under 2 MB');
      return;
    }
    const csv = await f.text();
    run(() => importSpendCsv({ csv }), (d) => `${d.imported.toLocaleString('en-IN')} rows, ${formatINR(d.totalPaise)} imported${d.errors.length ? `; ${d.errors.length} lines skipped` : ''}`, () => {
      if (fileRef.current) fileRef.current.value = '';
    });
  };

  return (
    <div className="grid gap-4 rounded-lg border border-border bg-surface p-4" data-testid="spend-tools">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-display text-h4 font-semibold">Add ad spend</h2>
        <Button size="sm" variant="secondary" disabled={pending} data-testid="pull-meta" onClick={() => run(() => pullSpendFromPlatforms({ platform: 'meta', days: 30, today }), (d) => `Meta: ${d.rows} days of spend from ${d.campaigns} campaigns (test data)`)}>Pull from Meta</Button>
        <Button size="sm" variant="secondary" disabled={pending} data-testid="pull-google" onClick={() => run(() => pullSpendFromPlatforms({ platform: 'google', days: 30, today }), (d) => `Google: ${d.rows} days of spend from ${d.campaigns} campaigns (test data)`)}>Pull from Google</Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => fileRef.current?.click()}>Upload CSV</Button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" data-testid="spend-csv" aria-label="Ad spend CSV file" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      <p className="text-ui-sm text-fg-muted">CSV columns: date, platform, campaign (code or name), spend in rupees, and optional impressions, clicks, leads. Until the ad accounts are connected, Meta and Google pulls bring in test numbers.</p>
      <form
        className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addSpend({ platform, campaignId: campaignId || null, date, spendPaise: rupeesToPaise(amount) }), 'Spend added', () => setAmount(''));
        }}
      >
        <div className="grid gap-1">
          <Label htmlFor="sp-platform">Platform</Label>
          <NativeSelect id="sp-platform" value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)}>
            {SPEND_PLATFORMS.map((p) => <option key={p} value={p}>{CHANNEL_LABEL[p as Channel] ?? p}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="sp-campaign">Campaign</Label>
          <NativeSelect id="sp-campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">Not linked</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="sp-date">Date</Label>
          <Input id="sp-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="sp-amount">Spend (₹)</Label>
          <Input id="sp-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        <div className="flex items-end">
          <Button size="sm" type="submit" disabled={pending}>Add spend</Button>
        </div>
      </form>
    </div>
  );
}
