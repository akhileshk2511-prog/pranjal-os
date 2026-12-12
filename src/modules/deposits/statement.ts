// Plain-text deposit statement for WhatsApp, shared with the tenant and the landlord.
import { formatDate, formatINR } from '@/lib/format';
import { EVENT_LABEL, type DepositEvent, type DepositSummary } from './service';

export interface StatementLine {
  event: DepositEvent;
  receiptNo: string;
  amountPaise: number;
  occurredAt: string;
  reference: string | null;
  note: string | null;
  proofUrl?: string | null;
}

export function statementText(i: {
  firstName: string;
  orgName: string;
  leaseCode: string;
  place: string;
  summary: DepositSummary;
  lines: StatementLine[];
}): string {
  const s = i.summary;
  const out: string[] = [];
  out.push(`Hi ${i.firstName || 'there'}, here is the security deposit statement for lease ${i.leaseCode} (${i.place}).`);
  out.push('');
  out.push(`Agreed deposit: ${formatINR(s.agreedPaise)}`);
  for (const l of i.lines) {
    const bits = [`${formatDate(l.occurredAt)}: ${EVENT_LABEL[l.event]} ${formatINR(l.amountPaise)}`];
    if (l.reference) bits.push(`ref ${l.reference}`);
    if (l.note) bits.push(l.note);
    bits.push(`receipt ${l.receiptNo}`);
    out.push(bits.join(', '));
    if (l.proofUrl) out.push(`Proof: ${l.proofUrl}`);
  }
  out.push('');
  if (s.pendingPaise > 0) out.push(`Still to be paid: ${formatINR(s.pendingPaise)}`);
  if (s.deductionsPaise > 0) out.push(`Total deductions: ${formatINR(s.deductionsPaise)}`);
  if (s.refundedPaise > 0) out.push(`Total refunded: ${formatINR(s.refundedPaise)}`);
  out.push(s.settled ? 'The deposit is fully settled.' : `Deposit still held: ${formatINR(s.refundablePaise)}`);
  out.push('');
  out.push(`Reply here if anything does not match your records. ${i.orgName}`);
  return out.join('\n');
}
