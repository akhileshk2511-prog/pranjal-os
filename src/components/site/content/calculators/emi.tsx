'use client';
import * as React from 'react';
import { emi } from '@/lib/calculators/emi';
import { Disclaimer, NumberField, ResultRow } from './fields';
import { rs, rsCompact } from './rupees';

export interface EmiCalculatorProps {
  /** Property price in rupees, used to prefill an 80% loan. */
  price?: number;
  defaultRatePct?: number;
  defaultYears?: number;
  compact?: boolean;
}

export function EmiCalculator({ price, defaultRatePct = 8.5, defaultYears = 20, compact }: EmiCalculatorProps) {
  const [loan, setLoan] = React.useState(price ? Math.round(price * 0.8) : 1_00_00_000);
  const [rate, setRate] = React.useState(defaultRatePct);
  const [years, setYears] = React.useState(defaultYears);
  const r = React.useMemo(() => emi({ principal: loan, annualRatePct: rate, tenureMonths: Math.round(years * 12) }), [loan, rate, years]);
  const interestShare = r.totalPayment > 0 ? Math.round((r.totalInterest / r.totalPayment) * 100) : 0;
  return (
    <section aria-labelledby="emi-h" className="rounded-2xl border border-line bg-white p-5">
      <h2 id="emi-h" className="font-display text-lg font-bold text-ink">EMI calculator</h2>
      <div className={`mt-4 grid gap-4 ${compact ? '' : 'sm:grid-cols-3'}`}>
        <NumberField id="emi-loan" label="Loan amount" prefix="₹" value={loan} onChange={setLoan} step={100000} hint={rsCompact(loan)} />
        <NumberField id="emi-rate" label="Interest rate" suffix="% a year" value={rate} onChange={setRate} step={0.05} max={30} />
        <NumberField id="emi-years" label="Tenure" suffix="years" value={years} onChange={setYears} min={1} max={30} />
      </div>
      <dl className="mt-4">
        <ResultRow label="Monthly EMI" value={rs(r.emi)} strong />
        <ResultRow label="Total interest" value={rs(r.totalInterest)} />
        <ResultRow label="Total payment" value={rs(r.totalPayment)} />
      </dl>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-50" aria-hidden>
        <div className="h-full bg-brand-600" style={{ width: `${100 - interestShare}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate">Principal {100 - interestShare}%, interest {interestShare}% of total payment.</p>
      {!compact && r.schedule.length > 0 ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-brand-600">Year by year</summary>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="w-full text-sm tabular-nums">
              <thead><tr className="text-left text-slate"><th className="py-1">Year</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead>
              <tbody>
                {r.schedule.map((y) => (
                  <tr key={y.year} className="border-t border-line"><td className="py-1">{y.year}</td><td>{rsCompact(y.principalPaid)}</td><td>{rsCompact(y.interestPaid)}</td><td>{rsCompact(y.closingBalance)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
      <Disclaimer />
    </section>
  );
}
