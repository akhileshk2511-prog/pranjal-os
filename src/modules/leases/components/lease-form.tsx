'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatDate, formatINR, parseINR } from '@/lib/format';
import { createLease } from '../actions';
import { addDays, addMonths, buildRentSchedule, lockInEndsOn, noticeBy, termMonths } from '../service';
import { EscalationTable } from './escalation-table';
import { ContactPicker, inputCls, ListingPicker, type ContactOption, type ListingOption } from './pickers';

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-ui">
      <span className="font-medium text-fg">{label}</span>
      {children}
      {error ? <span className="text-caption text-danger-text">{error}</span> : hint ? <span className="text-caption text-fg-muted">{hint}</span> : null}
    </label>
  );
}

const num = (s: string): number | null => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));

export function LeaseForm({ today }: { today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [listing, setListing] = useState<ListingOption | null>(null);
  const [landlord, setLandlord] = useState<ContactOption | null>(null);
  const [tenants, setTenants] = useState<ContactOption[]>([]);
  const [startDate, setStartDate] = useState(today);
  const [months, setMonths] = useState('11');
  const [endDate, setEndDate] = useState(addDays(addMonths(today, 11), -1));
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [lockIn, setLockIn] = useState('6');
  const [notice, setNotice] = useState('30');
  const [esc, setEsc] = useState('5');
  const [every, setEvery] = useState('12');
  const [dueDay, setDueDay] = useState('5');
  const [maintenanceBy, setMaintenanceBy] = useState<'owner' | 'tenant'>('owner');
  const [agreementType, setAgreementType] = useState<'leave_and_licence' | 'commercial_lease' | 'rental_agreement'>('leave_and_licence');
  const [brokerage, setBrokerage] = useState('');
  const [notes, setNotes] = useState('');
  const [activate, setActivate] = useState(true);

  const rentPaise = parseINR(rent) ?? 0;
  const validDates = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && endDate > startDate;
  const term = validDates ? termMonths(startDate, endDate) : 0;
  const schedule = useMemo(
    () => (validDates && rentPaise ? buildRentSchedule({ startDate, endDate, rentPaiseMonthly: rentPaise, escalationPercent: num(esc), escalationEveryMonths: num(every), rentDueDay: num(dueDay) ?? 5 }) : []),
    [validDates, startDate, endDate, rentPaise, esc, every, dueDay],
  );

  function pickListing(l: ListingOption | null) {
    setListing(l);
    setLandlord(null);
    if (l?.rentPaise && !rent) setRent(String(l.rentPaise / 100));
    if (l?.depositPaise && !deposit) setDeposit(String(l.depositPaise / 100));
  }

  function setTerm(startIso: string, m: string) {
    const n = num(m);
    if (/^\d{4}-\d{2}-\d{2}$/.test(startIso) && n && n > 0 && n <= 120) setEndDate(addDays(addMonths(startIso, n), -1));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!listing) errs.listingId = 'Pick the listing being let out';
    if (!landlord) errs.licensorContactId = 'Pick the landlord';
    if (!tenants.length) errs.licenseeContactIds = 'Add at least one tenant';
    if (!rentPaise) errs.rentPaiseMonthly = 'Enter the monthly rent';
    const depositPaise = deposit.trim() ? parseINR(deposit) : 0;
    if (depositPaise == null) errs.depositPaise = 'Enter an amount like 1,50,000 or 1.5 L';
    if (!validDates) errs.endDate = 'End date must be after the start date';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const res = await createLease({
        listingId: listing!.id,
        licensorContactId: landlord!.id,
        licenseeContactIds: tenants.map((t) => t.id),
        agreementType,
        startDate,
        endDate,
        rentPaiseMonthly: rentPaise,
        depositPaise: depositPaise ?? 0,
        lockInMonths: num(lockIn),
        noticePeriodDays: num(notice) ?? 30,
        escalationPercent: num(esc) || null,
        escalationEveryMonths: num(esc) ? num(every) : null,
        rentDueDay: num(dueDay) ?? 5,
        maintenanceBy,
        brokeragePaise: brokerage.trim() ? parseINR(brokerage) : null,
        notes: notes || null,
        activate,
      });
      if (!res.ok) {
        const fe: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.fieldErrors ?? {})) if (v[0]) fe[k] = v[0];
        setErrors(fe);
        toast.error(res.error);
        return;
      }
      toast.success(`Lease ${res.data.code} created`);
      router.push(`/app/leases/${res.data.id}`);
    });
  }

  const lockEnds = validDates ? lockInEndsOn(startDate, num(lockIn)) : null;

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_22rem]" data-testid="lease-form">
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4">
          <h2 className="font-display text-h4 font-semibold">Property and people</h2>
          <Field label="Listing" error={errors.listingId}>
            <ListingPicker value={listing} onChange={pickListing} />
          </Field>
          <Field label="Landlord (licensor)" error={errors.licensorContactId} hint="Owners of the property are listed first.">
            {landlord ? (
              <div className="flex items-center justify-between rounded-sm border border-border px-3 py-2 text-ui" data-testid="picked-landlord">
                <span>{landlord.name} <span className="text-fg-muted">{landlord.phoneMasked}</span></span>
                <button type="button" className="text-ui-sm text-fg-muted hover:text-fg" onClick={() => setLandlord(null)}>Change</button>
              </div>
            ) : (
              <ContactPicker label="Search the landlord by name or phone" propertyId={listing?.propertyId} exclude={tenants.map((t) => t.id)} onPick={setLandlord} testId="landlord-search" />
            )}
          </Field>
          <Field label="Tenants (licensees)" error={errors.licenseeContactIds} hint="The first tenant gets reminders and the deposit statement.">
            <div className="flex flex-col gap-2">
              {tenants.map((t, i) => (
                <div key={t.id} className="flex items-center justify-between rounded-sm border border-border px-3 py-2 text-ui" data-testid="picked-tenant">
                  <span>{t.name} <span className="text-fg-muted">{t.phoneMasked}</span>{i === 0 ? <span className="ml-2 text-caption text-fg-muted">Primary</span> : null}</span>
                  <button type="button" className="text-ui-sm text-fg-muted hover:text-fg" onClick={() => setTenants(tenants.filter((x) => x.id !== t.id))}>Remove</button>
                </div>
              ))}
              {tenants.length < 6 && <ContactPicker label="Search a tenant by name or phone" exclude={[...tenants.map((t) => t.id), landlord?.id ?? '']} onPick={(c) => setTenants([...tenants, c])} testId="tenant-search" />}
            </div>
          </Field>
        </section>

        <section className="grid gap-4 rounded-md border border-border bg-surface p-4 md:grid-cols-2">
          <h2 className="font-display text-h4 font-semibold md:col-span-2">Term and money</h2>
          <Field label="Agreement type">
            <select className={inputCls} value={agreementType} onChange={(e) => setAgreementType(e.target.value as typeof agreementType)}>
              <option value="leave_and_licence">Leave and licence</option>
              <option value="commercial_lease">Commercial lease</option>
              <option value="rental_agreement">Rental agreement</option>
            </select>
          </Field>
          <Field label="Start date">
            <input type="date" className={inputCls} value={startDate} onChange={(e) => { setStartDate(e.target.value); setTerm(e.target.value, months); }} data-testid="start-date" />
          </Field>
          <Field label="Term in months" hint="Most leave and licence agreements in Mumbai run 11 months.">
            <input inputMode="numeric" className={inputCls} value={months} onChange={(e) => { setMonths(e.target.value); setTerm(startDate, e.target.value); }} />
          </Field>
          <Field label="End date" error={errors.endDate}>
            <input type="date" className={inputCls} value={endDate} onChange={(e) => setEndDate(e.target.value)} data-testid="end-date" />
          </Field>
          <Field label="Rent a month" error={errors.rentPaiseMonthly} hint={rentPaise ? formatINR(rentPaise) : 'For example 65,000 or 65k'}>
            <input inputMode="decimal" className={inputCls} value={rent} onChange={(e) => setRent(e.target.value)} data-testid="rent" />
          </Field>
          <Field label="Security deposit" error={errors.depositPaise} hint={parseINR(deposit) ? formatINR(parseINR(deposit)!) : 'For example 3,00,000 or 3 L'}>
            <input inputMode="decimal" className={inputCls} value={deposit} onChange={(e) => setDeposit(e.target.value)} data-testid="deposit" />
          </Field>
          <Field label="Rent goes up by (%)" hint="Leave empty for flat rent.">
            <input inputMode="decimal" className={inputCls} value={esc} onChange={(e) => setEsc(e.target.value)} data-testid="escalation" />
          </Field>
          <Field label="Every (months)">
            <input inputMode="numeric" className={inputCls} value={every} onChange={(e) => setEvery(e.target.value)} />
          </Field>
          <Field label="Lock-in (months)" hint={lockEnds ? `Neither side can exit before ${formatDate(lockEnds)}` : undefined}>
            <input inputMode="numeric" className={inputCls} value={lockIn} onChange={(e) => setLockIn(e.target.value)} />
          </Field>
          <Field label="Notice period (days)" hint={validDates ? `Notice to leave at the end must be given by ${formatDate(noticeBy(endDate, num(notice) ?? 30))}` : undefined}>
            <input inputMode="numeric" className={inputCls} value={notice} onChange={(e) => setNotice(e.target.value)} />
          </Field>
          <Field label="Rent due on day">
            <input inputMode="numeric" className={inputCls} value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
          </Field>
          <Field label="Society maintenance paid by">
            <select className={inputCls} value={maintenanceBy} onChange={(e) => setMaintenanceBy(e.target.value as 'owner' | 'tenant')}>
              <option value="owner">Landlord</option>
              <option value="tenant">Tenant</option>
            </select>
          </Field>
          <Field label="Our brokerage" hint="Optional. Usually one month's rent from each side.">
            <input inputMode="decimal" className={inputCls} value={brokerage} onChange={(e) => setBrokerage(e.target.value)} />
          </Field>
          <Field label="Notes">
            <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </Field>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <h2 className="font-display text-h4 font-semibold">Preview</h2>
          {term > 0 && rentPaise ? (
            <>
              <p className="text-ui text-fg-muted">{term} months, {schedule.length} rent payments.</p>
              <EscalationTable rentPaise={rentPaise} pct={num(esc)} every={num(every)} months={term} />
            </>
          ) : (
            <p className="text-ui text-fg-muted">Enter the dates and rent to see the rent schedule.</p>
          )}
          <label className="flex items-center gap-2 text-ui">
            <input type="checkbox" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
            Agreement is signed, start the lease now
          </label>
          <Button type="submit" disabled={pending} data-testid="create-lease">{pending ? 'Saving' : activate ? 'Create and activate' : 'Save as draft'}</Button>
        </section>
      </aside>
    </form>
  );
}
