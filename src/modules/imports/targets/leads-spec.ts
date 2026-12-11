// Leads import (portal exports, old CRM sheets, event lists). Client-safe spec; the committer is in leads-commit.ts.
// Each row goes through captureLead, so phone dedupe and re-engagement work exactly as for live enquiries.
import { z } from 'zod';
import { parseINR } from '@/lib/format';
import type { ImportSpec } from '../types';

const opt = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === undefined || v === '' ? undefined : v), t.optional());

const phone = z.string().transform((s, ctx) => {
  const digits = s.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not a 10 digit Indian mobile number` });
    return z.NEVER;
  }
  return `+91${ten}`;
});

/** "1.25 Cr", "85 L", "45k", "8500000" to paise (shared parser). Null when not understood or zero. */
export function parseMoneyToPaise(input: string): number | null {
  const p = parseINR(input.replace(/^inr/i, ''));
  return p && p > 0 ? p : null;
}

const money = z.string().transform((s, ctx) => {
  const p = parseMoneyToPaise(s);
  if (p === null) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not an amount (try 1.2 Cr, 85 L or 45000)` });
    return z.NEVER;
  }
  return p;
});

const intent = z.string().transform((s, ctx) => {
  const v = s.trim().toLowerCase();
  if (/^(buy|purchase|sale|resale|buyer)/.test(v)) return 'buy' as const;
  if (/^(rent|rental|tenant|lease ?in)/.test(v)) return 'rent' as const;
  if (/^(lease|commercial lease)/.test(v)) return 'lease' as const;
  if (/^(invest)/.test(v)) return 'invest' as const;
  if (/^(sell|seller)/.test(v)) return 'sell' as const;
  if (/^(let|landlord|let out)/.test(v)) return 'let_out' as const;
  ctx.addIssue({ code: 'custom', message: `"${s}" is not buy, rent, lease, invest, sell or let out` });
  return z.NEVER;
});

const bhk = z.string().transform((s, ctx) => {
  const m = s.toLowerCase().match(/(\d+(?:\.\d)?)/);
  if (!m) {
    if (/studio|1rk|rk/.test(s.toLowerCase())) return 0.5;
    ctx.addIssue({ code: 'custom', message: `"${s}" is not a BHK count` });
    return z.NEVER;
  }
  return Number(m[1]);
});

export const leadRowSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(2, 'Name is required').max(120),
  phone,
  email: opt(z.email('Not a valid email')),
  source: opt(z.string().trim().max(60)),
  subSource: opt(z.string().trim().max(120)),
  intent: opt(intent),
  bhk: opt(bhk),
  budget: opt(money),
  rent: opt(money),
  deposit: opt(money),
  locality: opt(z.string().trim().max(200)),
  notes: opt(z.string().max(2000)),
  externalId: opt(z.string().trim().max(200)),
});

export type LeadImportRow = z.output<typeof leadRowSchema>;

export const leadsSpec: ImportSpec<LeadImportRow> = {
  entity: 'leads',
  label: 'Leads',
  module: 'leads',
  rowSchema: leadRowSchema as unknown as ImportSpec<LeadImportRow>['rowSchema'],
  fields: [
    { key: 'name', label: 'Name', required: true, aliases: ['full name', 'customer name', 'lead name', 'client name', 'contact name'] },
    { key: 'phone', label: 'Mobile', required: true, aliases: ['mobile number', 'phone number', 'contact number', 'contact', 'whatsapp'] },
    { key: 'email', label: 'Email', aliases: ['email id', 'e mail', 'mail'] },
    { key: 'source', label: 'Source', aliases: ['lead source', 'portal', 'channel', 'medium'], hint: 'Portal or channel, e.g. 99acres, MagicBricks, Walk in' },
    { key: 'subSource', label: 'Sub-source', aliases: ['sub source', 'campaign', 'ad name', 'form name', 'project'] },
    { key: 'intent', label: 'Looking to', aliases: ['requirement', 'purpose', 'type', 'buy or rent', 'transaction type'] },
    { key: 'bhk', label: 'BHK', aliases: ['configuration', 'bedrooms', 'unit type'] },
    { key: 'budget', label: 'Budget', aliases: ['max budget', 'price', 'budget max'], hint: 'For buyers, e.g. 1.5 Cr or 85 L' },
    { key: 'rent', label: 'Rent', aliases: ['monthly rent', 'rent budget', 'max rent'] },
    { key: 'deposit', label: 'Deposit', aliases: ['security deposit'] },
    { key: 'locality', label: 'Areas', aliases: ['locality', 'location', 'preferred location', 'area', 'micro market'], hint: 'One or more area names separated by commas' },
    { key: 'notes', label: 'Notes', aliases: ['remarks', 'comments', 'message', 'enquiry'] },
    { key: 'externalId', label: 'Portal lead id', aliases: ['lead id', 'enquiry id', 'id', 'reference'] },
  ],
  sample: [
    { name: 'Sample Buyer Demo', phone: '+91 90000 81001', email: 'buyer@example.com', source: '99acres', intent: 'Buy', bhk: '2', budget: '1.8 Cr', locality: 'Lokhandwala', notes: 'Wants a park facing flat' },
    { name: 'Sample Tenant Demo', phone: '+91 90000 81002', source: 'MagicBricks', intent: 'Rent', bhk: '1', rent: '45000', deposit: '2 L', locality: 'Four Bungalows, Seven Bungalows' },
  ],
};
