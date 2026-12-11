// Rent vs buy over a horizon. Rupees. A simple, transparent model; not advice.
import { emi } from './emi';
import { stampDuty, type BuyerProfile } from './stamp-duty';

export interface RentVsBuyInput {
  price: number;
  downPayment: number;
  annualRatePct: number;
  tenureMonths: number;
  monthlyRent: number;
  rentEscalationPct: number; // per year, typical leave and licence escalation
  appreciationPct: number; // per year
  investmentReturnPct: number; // per year on money not spent
  maintenancePerMonth: number;
  years: number;
  buyer?: BuyerProfile;
}

export interface RentVsBuyResult {
  totalRentPaid: number;
  buyOutflow: number;
  homeValueAtEnd: number;
  loanBalanceAtEnd: number;
  buyNetWorth: number;
  rentNetWorth: number;
  better: 'buy' | 'rent';
  difference: number;
}

export function rentVsBuy(i: RentVsBuyInput): RentVsBuyResult {
  const loan = Math.max(0, i.price - i.downPayment);
  const e = emi({ principal: loan, annualRatePct: i.annualRatePct, tenureMonths: i.tenureMonths });
  const duty = stampDuty({ agreementValue: i.price, buyer: i.buyer ?? 'man' }).total;
  const months = i.years * 12;
  const mr = i.investmentReturnPct / 12 / 100;

  let rent = i.monthlyRent;
  let totalRent = 0;
  // Renter invests the down payment + duty upfront and each month's (buy cost - rent) difference.
  let renterPot = i.downPayment + duty;
  let buyOutflow = i.downPayment + duty;
  for (let m = 1; m <= months; m++) {
    const buyCost = (m <= i.tenureMonths ? e.emi : 0) + i.maintenancePerMonth;
    buyOutflow += buyCost;
    totalRent += rent;
    renterPot = renterPot * (1 + mr) + (buyCost - rent);
    if (m % 12 === 0) rent *= 1 + i.rentEscalationPct / 100;
  }
  const homeValue = i.price * Math.pow(1 + i.appreciationPct / 100, i.years);
  const yearRow = e.schedule[Math.min(i.years, e.schedule.length) - 1];
  const balance = i.years * 12 >= i.tenureMonths ? 0 : (yearRow?.closingBalance ?? loan);
  const buyNet = homeValue - balance;
  return {
    totalRentPaid: Math.round(totalRent),
    buyOutflow: Math.round(buyOutflow),
    homeValueAtEnd: Math.round(homeValue),
    loanBalanceAtEnd: Math.round(balance),
    buyNetWorth: Math.round(buyNet),
    rentNetWorth: Math.round(renterPot),
    better: buyNet >= renterPot ? 'buy' : 'rent',
    difference: Math.round(Math.abs(buyNet - renterPot)),
  };
}
