// Payment maths (F10.7). Pure.
// Delay interest: MahaRERA rules set it at the State Bank of India highest MCLR plus 2% a year, simple interest
// per day of delay. The MCLR changes, so the rate is a setting; the default below is a placeholder to replace
// with the current SBI figure before going live.
import { roundRupee } from '@/modules/pricing/engine';

export const DEFAULT_DELAY_INTEREST_PERCENT = 10.75;
export const GRACE_DAYS = 0;

const DAY = 86_400_000;

export function daysLate(dueDate: string, paidOn: string): number {
  const d = Math.round((Date.parse(`${paidOn}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / DAY);
  return Math.max(0, d - GRACE_DAYS);
}

/** Simple interest on the unpaid amount for each day late. */
export function delayInterest(unpaidPaise: number, dueDate: string, asOf: string, annualPercent = DEFAULT_DELAY_INTEREST_PERCENT): number {
  const days = daysLate(dueDate, asOf);
  if (days === 0 || unpaidPaise <= 0) return 0;
  return roundRupee((unpaidPaise * annualPercent * days) / (100 * 365));
}

/**
 * Splits a payment against a demand into interest, base and GST. Interest is cleared first, then base and GST in
 * proportion, so a part payment carries its share of GST.
 */
export function allocatePayment(
  amountPaise: number,
  due: { basePaise: number; gstPaise: number; interestPaise: number },
): { interestPaise: number; basePaise: number; gstPaise: number; excessPaise: number } {
  let left = Math.max(0, amountPaise);
  const interest = Math.min(left, Math.max(0, due.interestPaise));
  left -= interest;
  const principal = Math.max(0, due.basePaise) + Math.max(0, due.gstPaise);
  const toPrincipal = Math.min(left, principal);
  left -= toPrincipal;
  const gst = principal > 0 ? Math.round((toPrincipal * due.gstPaise) / principal) : 0;
  return { interestPaise: interest, basePaise: toPrincipal - gst, gstPaise: gst, excessPaise: left };
}

/** GST on brokerage (SAC 997221, 18%). Intra-state (Maharashtra, code 27) splits into CGST and SGST. */
export const BROKERAGE_GST_PERCENT = 18;
export function gstSplit(subtotalPaise: number, placeOfSupply: string, homeStateCode = '27'): { cgstPaise: number; sgstPaise: number; igstPaise: number } {
  const total = roundRupee((subtotalPaise * BROKERAGE_GST_PERCENT) / 100);
  if (placeOfSupply.startsWith(`${homeStateCode}-`) || placeOfSupply === homeStateCode) {
    const half = roundRupee(total / 2);
    return { cgstPaise: half, sgstPaise: total - half, igstPaise: 0 };
  }
  return { cgstPaise: 0, sgstPaise: 0, igstPaise: total };
}

/** Indian financial year label for a date: 2026-12-12 is 26-27. */
export function financialYear(ymd: string): string {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}
