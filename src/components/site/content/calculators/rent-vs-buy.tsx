'use client';
import * as React from 'react';
import { rentVsBuy } from '@/lib/calculators/rent-vs-buy';
import { Disclaimer, NumberField, ResultRow } from './fields';
import { rs, rsCompact } from './rupees';

export function RentVsBuyCalculator() {
  const [price, setPrice] = React.useState(2_00_00_000);
  const [down, setDown] = React.useState(40_00_000);
  const [rent, setRent] = React.useState(80_000);
  const [rate, setRate] = React.useState(8.5);
  const [years, setYears] = React.useState(10);
  const [esc, setEsc] = React.useState(5);
  const [appr, setAppr] = React.useState(5);
  const [ret, setRet] = React.useState(8);
  const [maint, setMaint] = React.useState(8_000);
  const r = rentVsBuy({ price, downPayment: down, annualRatePct: rate, tenureMonths: 240, monthlyRent: rent, rentEscalationPct: esc, appreciationPct: appr, investmentReturnPct: ret, maintenancePerMonth: maint, years });
  return (
    <section aria-labelledby="rb-h" className="rounded-3xl bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.3)] ring-1 ring-sand-line sm:p-8">
      <h2 id="rb-h" className="font-display text-h2 font-bold tracking-display text-ink">Rent or buy?</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <NumberField id="rb-price" label="Home price" prefix="₹" value={price} onChange={setPrice} step={100000} hint={rsCompact(price)} />
        <NumberField id="rb-down" label="Down payment" prefix="₹" value={down} onChange={setDown} step={100000} hint={rsCompact(down)} />
        <NumberField id="rb-rent" label="Rent for a similar home" prefix="₹" suffix="/month" value={rent} onChange={setRent} step={1000} />
        <NumberField id="rb-rate" label="Loan interest" suffix="% a year" value={rate} onChange={setRate} step={0.05} />
        <NumberField id="rb-years" label="How long you will stay" suffix="years" value={years} onChange={setYears} min={1} max={20} />
        <NumberField id="rb-esc" label="Rent increase" suffix="% a year" value={esc} onChange={setEsc} step={0.5} />
        <NumberField id="rb-appr" label="Home price growth" suffix="% a year" value={appr} onChange={setAppr} step={0.5} />
        <NumberField id="rb-ret" label="Return on invested savings" suffix="% a year" value={ret} onChange={setRet} step={0.5} />
        <NumberField id="rb-maint" label="Maintenance if you buy" prefix="₹" suffix="/month" value={maint} onChange={setMaint} step={500} />
      </div>
      <dl className="mt-4">
        <ResultRow label={`After ${years} years, ${r.better === 'buy' ? 'buying' : 'renting'} leaves you ahead by`} value={rsCompact(r.difference)} strong />
        <ResultRow label="Net worth if you buy (home minus loan)" value={rsCompact(r.buyNetWorth)} />
        <ResultRow label="Net worth if you rent and invest" value={rsCompact(r.rentNetWorth)} />
        <ResultRow label="Total rent paid" value={rs(r.totalRentPaid)} />
      </dl>
      <Disclaimer>A simple model using your assumptions. It ignores tax benefits and transaction costs on a future sale. Not financial advice.</Disclaimer>
    </section>
  );
}
