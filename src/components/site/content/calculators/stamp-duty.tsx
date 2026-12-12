'use client';
import * as React from 'react';
import { stampDuty, type BuyerProfile } from '@/lib/calculators/stamp-duty';
import { RATES_CHECKED_ON } from '@/lib/calculators/sources';
import { Disclaimer, NumberField, ResultRow } from './fields';
import { rs, rsCompact } from './rupees';

const BUYERS: { value: BuyerProfile; label: string }[] = [
  { value: 'man', label: 'Man' },
  { value: 'woman', label: 'Woman' },
  { value: 'women_jointly', label: 'Women jointly' },
  { value: 'joint_with_man', label: 'Joint with a man' },
];

export interface StampDutyCalculatorProps {
  /** Property value in rupees. */
  price?: number;
  compact?: boolean;
}

export function StampDutyCalculator({ price, compact }: StampDutyCalculatorProps) {
  const [value, setValue] = React.useState(price ?? 2_00_00_000);
  const [rr, setRr] = React.useState(0);
  const [buyer, setBuyer] = React.useState<BuyerProfile>('man');
  const r = React.useMemo(() => stampDuty({ agreementValue: value, readyReckonerValue: rr || undefined, buyer }), [value, rr, buyer]);
  return (
    <section aria-labelledby="sd-h" className="rounded-3xl bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.3)] ring-1 ring-sand-line sm:p-8">
      <h2 id="sd-h" className="font-display text-h2 font-bold tracking-display text-ink">Stamp duty and registration (Mumbai)</h2>
      <div className={`mt-4 grid gap-4 ${compact ? '' : 'sm:grid-cols-2'}`}>
        <NumberField id="sd-value" label="Agreement value" prefix="₹" value={value} onChange={setValue} step={100000} hint={rsCompact(value)} />
        {!compact ? (
          <NumberField id="sd-rr" label="Ready reckoner value (optional)" prefix="₹" value={rr} onChange={setRr} step={100000} hint="Duty is charged on the higher of the two" />
        ) : null}
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">Buyer</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {BUYERS.map((b) => (
            <label key={b.value} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm ${buyer === b.value ? 'border-navy bg-navy text-white' : 'border-sand-line text-ink hover:bg-sand'}`}>
              <input type="radio" name="sd-buyer" value={b.value} checked={buyer === b.value} onChange={() => setBuyer(b.value)} className="sr-only" />
              {b.label}
            </label>
          ))}
        </div>
      </fieldset>
      <dl className="mt-4">
        <ResultRow label={`Stamp duty (${r.stampDutyPct - 1}%)`} value={rs(r.stampDuty)} />
        <ResultRow label="Metro cess (1%)" value={rs(r.metroCess)} />
        <ResultRow label="Registration fee (1%, max ₹30,000)" value={rs(r.registrationFee)} />
        <ResultRow label="Total to budget" value={rs(r.total)} strong />
      </dl>
      {r.concessionApplied ? <p className="mt-2 text-sm text-success-text">Includes the 1% concession for women buyers.</p> : null}
      <Disclaimer>
        Estimate using Maharashtra rates for Mumbai, checked on {RATES_CHECKED_ON}. Final duty depends on the ready reckoner rate and the sub-registrar. Not legal or financial advice.
      </Disclaimer>
    </section>
  );
}
