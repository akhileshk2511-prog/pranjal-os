'use client';
import * as React from 'react';
import { affordability } from '@/lib/calculators/affordability';
import { Disclaimer, NumberField, ResultRow } from './fields';
import { rs, rsCompact } from './rupees';

export function AffordabilityCalculator() {
  const [income, setIncome] = React.useState(2_50_000);
  const [emis, setEmis] = React.useState(0);
  const [down, setDown] = React.useState(40_00_000);
  const [rate, setRate] = React.useState(8.5);
  const [years, setYears] = React.useState(20);
  const r = affordability({ monthlyIncome: income, existingEmis: emis, downPayment: down, annualRatePct: rate, tenureMonths: years * 12 });
  return (
    <section aria-labelledby="af-h" className="rounded-3xl bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.3)] ring-1 ring-sand-line sm:p-8">
      <h2 id="af-h" className="font-display text-h2 font-bold tracking-display text-ink">How much home can I afford?</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NumberField id="af-income" label="Net monthly household income" prefix="₹" value={income} onChange={setIncome} step={10000} />
        <NumberField id="af-emis" label="Existing EMIs per month" prefix="₹" value={emis} onChange={setEmis} step={1000} />
        <NumberField id="af-down" label="Savings for down payment" prefix="₹" value={down} onChange={setDown} step={100000} hint={rsCompact(down)} />
        <NumberField id="af-rate" label="Interest rate" suffix="% a year" value={rate} onChange={setRate} step={0.05} />
        <NumberField id="af-years" label="Tenure" suffix="years" value={years} onChange={setYears} min={1} max={30} />
      </div>
      <dl className="mt-4">
        <ResultRow label="Home price you could consider" value={rsCompact(r.maxPrice)} strong />
        <ResultRow label="Loan amount" value={rsCompact(r.maxLoan)} />
        <ResultRow label="EMI you can carry (50% of income)" value={rs(r.maxEmi)} />
        <ResultRow label="Loan to value used" value={`${r.ltvPct}%`} />
      </dl>
      <p className="mt-2 text-sm text-slate">{r.limitedBy === 'income' ? 'Your income sets the limit.' : 'Your down payment sets the limit. Banks lend only part of the price.'} Remember to keep about 7% extra for stamp duty and registration.</p>
      <Disclaimer />
    </section>
  );
}
