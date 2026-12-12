'use client';
// New deal from a lead: pick the lead, the type (defaults to the lead's pipeline), optional listing code and value.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { searchHoldLeads, type LeadOption } from '@/modules/inventory/actions';
import { createDeal } from '../actions';
import { DEAL_TYPE_LABEL, parseRupees, type DealType } from '../service';

const TYPES = Object.keys(DEAL_TYPE_LABEL) as DealType[];

export function NewDealDialog() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [options, setOptions] = React.useState<LeadOption[]>([]);
  const [lead, setLead] = React.useState<LeadOption | null>(null);
  const [type, setType] = React.useState<DealType | ''>('');
  const [listingCode, setListingCode] = React.useState('');
  const [value, setValue] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});

  React.useEffect(() => {
    if (!open || lead) return;
    const t = setTimeout(() => void searchHoldLeads(q).then(setOptions), 150);
    return () => clearTimeout(t);
  }, [q, open, lead]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead) {
      setErrors({ leadId: ['Pick a lead'] });
      return;
    }
    const valuePaise = value.trim() ? parseRupees(value) : undefined;
    if (valuePaise === null) {
      setErrors({ valuePaise: ['Type an amount like 2.15 Cr, 85 L or 90,000'] });
      return;
    }
    setBusy(true);
    const r = await createDeal({ leadId: lead.id, dealType: type || undefined, listingCode: listingCode.trim() || undefined, valuePaise });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      toast.error(r.error);
      return;
    }
    toast.success(`Deal ${r.data.code} opened`);
    setOpen(false);
    router.push(`/app/deals/${r.data.code}`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="new-deal">New deal</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New deal</DialogTitle>
          <DialogDescription>Open a deal when a lead starts negotiating. Offers, documents and the stage live on the deal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            Lead
            <Input value={lead ? `${lead.code}, ${lead.name}` : q} onChange={(e) => { setLead(null); setQ(e.target.value); }} placeholder="Search by name or L- code" data-testid="deal-lead-search" aria-invalid={!!errors.leadId} />
            {errors.leadId && <span className="text-danger-text">{errors.leadId[0]}</span>}
          </label>
          {!lead && options.length > 0 && (
            <ul className="max-h-40 overflow-y-auto rounded-md border border-border text-ui" role="listbox" aria-label="Leads">
              {options.map((o) => (
                <li key={o.id}>
                  <button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left hover:bg-neutral-50" onClick={() => setLead(o)} data-testid="deal-lead-option">
                    <span className="font-medium">{o.name}</span> <span className="text-fg-muted">{o.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            Deal type
            <select value={type} onChange={(e) => setType(e.target.value as DealType | '')} className="h-9 rounded-sm border border-border bg-surface px-2 text-ui text-fg" data-testid="deal-type">
              <option value="">Same as the lead</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>{DEAL_TYPE_LABEL[t]}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            Listing code (optional)
            <Input value={listingCode} onChange={(e) => setListingCode(e.target.value)} placeholder="PP-R-1042" aria-invalid={!!errors.listingCode} />
            {errors.listingCode && <span className="text-danger-text">{errors.listingCode[0]}</span>}
          </label>
          <label className="flex flex-col gap-1 text-caption text-fg-muted">
            Expected value (optional)
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="2.15 Cr or 85,000" inputMode="decimal" aria-invalid={!!errors.valuePaise} />
            {errors.valuePaise && <span className="text-danger-text">{errors.valuePaise[0]}</span>}
          </label>
          <Button type="submit" disabled={busy} data-testid="create-deal">{busy ? 'Opening' : 'Open deal'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
