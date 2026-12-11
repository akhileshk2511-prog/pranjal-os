// Owners and landlords import (contacts with the owner role). Client-safe.
import { z } from 'zod';
import type { ImportSpec } from '../types';

const opt = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === undefined || v === '' ? undefined : v), t.optional());

const phone = z.string().transform((s, ctx) => {
  const digits = s.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (ten.length !== 10) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not a 10 digit mobile number` });
    return z.NEVER;
  }
  return `+91${ten}`;
});

export const ownerRowSchema = z.object({
  fullName: z.string({ error: 'Name is required' }).min(2, 'Name is required').max(120),
  phone,
  email: opt(z.email('Not a valid email')),
  altPhone: opt(phone),
  role: opt(
    z.string().transform((s) => (/landlord|rent|let/i.test(s) ? ('landlord' as const) : ('owner' as const))),
  ),
  locality: opt(z.string().max(120)),
  language: opt(z.string().max(40)),
  notes: opt(z.string().max(2000)),
});

export type OwnerImportRow = z.output<typeof ownerRowSchema>;

export const ownersSpec: ImportSpec<OwnerImportRow> = {
  entity: 'owners',
  label: 'Owners and landlords',
  module: 'owners',
  rowSchema: ownerRowSchema as unknown as ImportSpec<OwnerImportRow>['rowSchema'],
  fields: [
    { key: 'fullName', label: 'Name', required: true, aliases: ['owner name', 'full name', 'landlord', 'owner', 'contact name'] },
    { key: 'phone', label: 'Mobile', required: true, aliases: ['phone', 'mobile number', 'contact', 'contact number', 'whatsapp'] },
    { key: 'email', label: 'Email', aliases: ['email id', 'e mail', 'mail'] },
    { key: 'altPhone', label: 'Other phone', aliases: ['alternate', 'alt phone', 'landline', 'phone 2'] },
    { key: 'role', label: 'Owner or landlord', aliases: ['type', 'role', 'category'] },
    { key: 'locality', label: 'Area', aliases: ['locality', 'location', 'address'] },
    { key: 'language', label: 'Language', aliases: ['preferred language'] },
    { key: 'notes', label: 'Notes', aliases: ['remarks', 'comments'] },
  ],
  sample: [{ fullName: 'Sample Owner Demo', phone: '+91 90000 80001', email: 'owner@example.com', role: 'Landlord', locality: 'Lokhandwala' }],
};
