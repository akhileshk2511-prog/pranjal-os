'use client';
import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCount, formatINR, maskPhone } from '@/lib/format';
import { StatusBadge, useRun } from '@/modules/bookings/components/bits';
import { addPartner } from '../actions';
import type { PartnerRow } from '../queries';
import { PARTNER_KIND_LABEL, PARTNER_STATUS_LABEL, type PartnerKind } from '../rules';

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top';

export function PartnersView({ kind, rows, basePath, canCreate }: { kind: PartnerKind; rows: PartnerRow[]; basePath: string; canCreate: boolean }) {
  const { run, pending } = useRun();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const label = PARTNER_KIND_LABEL[kind].toLowerCase();
  const shown = q.trim()
    ? rows.filter((r) => `${r.firmName} ${r.contactName} ${r.reraNumber ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    : rows;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input placeholder={`Search ${label}s by firm, person or RERA number`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" aria-label="Search partners" data-testid="partner-search" />
        {canCreate ? (
          <Button size="sm" variant={open ? 'secondary' : 'primary'} onClick={() => setOpen((v) => !v)} data-testid="partner-add-toggle">
            {open ? 'Close' : `Add ${label}`}
          </Button>
        ) : null}
      </div>
      {open && canCreate ? (
        <form
          className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="partner-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const form = e.currentTarget;
            run(
              () =>
                addPartner({
                  kind,
                  firmName: String(f.get('firmName') ?? ''),
                  contactName: String(f.get('contactName') ?? ''),
                  phone: String(f.get('phone') ?? ''),
                  email: String(f.get('email') ?? ''),
                  reraNumber: String(f.get('reraNumber') ?? ''),
                }),
              'Partner added as invited',
              () => {
                form.reset();
                setOpen(false);
              },
            );
          }}
        >
          <div className="grid gap-1">
            <Label htmlFor="pt-firm">Firm name</Label>
            <Input id="pt-firm" name="firmName" required minLength={2} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pt-person">Contact person</Label>
            <Input id="pt-person" name="contactName" required minLength={2} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pt-phone">Mobile number</Label>
            <Input id="pt-phone" name="phone" inputMode="tel" required placeholder="+91 98XXX XXXXX" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pt-email">Email (optional)</Label>
            <Input id="pt-email" name="email" type="email" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pt-rera">MahaRERA agent number (optional)</Label>
            <Input id="pt-rera" name="reraNumber" placeholder="A518XXXXXXXX" />
          </div>
          <div className="flex items-end">
            <Button size="sm" type="submit" disabled={pending}>Save {label}</Button>
          </div>
        </form>
      ) : null}
      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-ui text-fg-muted" data-testid="partner-empty">
          {rows.length === 0 ? `No ${label}s yet. Add one to share listings and accept client registrations.` : 'Nothing matches that search.'}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-ui-sm" data-testid="partner-table">
            <thead className="border-b border-border bg-canvas-alt">
              <tr>
                <th className={`${th} pl-3`}>Firm</th>
                <th className={th}>Status</th>
                <th className={th}>RERA</th>
                <th className={`${th} text-right`}>Clients registered</th>
                <th className={`${th} text-right`}>Protected now</th>
                <th className={`${th} text-right`}>Converted</th>
                <th className={`${th} text-right`}>Listings shared</th>
                <th className={`${th} text-right`}>Commission due</th>
                <th className={`${th} text-right`}>Paid</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0" data-testid="partner-row">
                  <td className={`${td} pl-3`}>
                    <Link href={`${basePath}/${r.id}`} className="font-medium text-fg hover:underline">{r.firmName}</Link>
                    <div className="text-caption text-fg-muted">
                      {r.contactName}
                      {r.phone ? ` · ${maskPhone(r.phone)}` : ''}
                    </div>
                  </td>
                  <td className={td}><StatusBadge status={r.status} /><span className="sr-only">{PARTNER_STATUS_LABEL[r.status]}</span></td>
                  <td className={`${td} text-fg-muted`}>{r.reraNumber ?? 'Not given'}</td>
                  <td className={`${td} tnum text-right`}>{formatCount(r.registrations)}</td>
                  <td className={`${td} tnum text-right`}>{formatCount(r.protectedNow)}</td>
                  <td className={`${td} tnum text-right`}>{formatCount(r.converted)}</td>
                  <td className={`${td} tnum text-right`}>{formatCount(r.sharedListings)}</td>
                  <td className={`${td} tnum text-right`}>{formatINR(r.outstandingPaise)}</td>
                  <td className={`${td} tnum text-right`}>{formatINR(r.paidPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
