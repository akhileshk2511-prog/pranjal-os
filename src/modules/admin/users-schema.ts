import { z } from 'zod';
import { userAvailability } from '@/db/schema/enums';

export const AVAILABILITY = userAvailability.enumValues;
export const AVAILABILITY_LABELS: Record<(typeof AVAILABILITY)[number], string> = {
  available: 'Available',
  away: 'Away',
  on_leave: 'On leave',
  offline: 'Offline',
};
export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'mr', label: 'Marathi' },
  { value: 'gu', label: 'Gujarati' },
] as const;

/** Indian mobile: 10 digits starting 6 to 9, with optional +91 / 0 prefix and spaces. Normalised to +91XXXXXXXXXX. */
export const indianPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .refine((v) => v === '' || /^(\+91|91|0)?[6-9]\d{9}$/.test(v), 'Enter a 10 digit Indian mobile number')
  .transform((v) => (v === '' ? null : `+91${v.slice(-10)}`));

const userFields = {
  fullName: z.string().trim().min(2, 'Enter the full name').max(120),
  email: z.email('Enter a valid email').trim().toLowerCase(),
  phone: indianPhone.nullable().optional(),
  title: z.string().trim().max(80).transform((v) => (v === '' ? null : v)).nullable().optional(),
  roleId: z.uuid('Pick a role'),
  branchId: z.uuid().nullable().optional(),
  managerId: z.uuid().nullable().optional(),
  languages: z.array(z.string().min(2).max(5)).max(10).default([]),
  territoryIds: z.array(z.uuid()).max(50).default([]),
  teamIds: z.array(z.uuid()).max(20).default([]),
};

export const createUserInput = z.object(userFields);
export type CreateUserInput = z.input<typeof createUserInput>;

export const updateUserInput = z
  .object({ id: z.uuid(), ...userFields, isActive: z.boolean() })
  .refine((v) => v.managerId !== v.id, { message: 'A person cannot be their own manager', path: ['managerId'] });
export type UpdateUserInput = z.input<typeof updateUserInput>;

export const setActiveInput = z.object({ id: z.uuid(), isActive: z.boolean() });
export const availabilityInput = z.object({ availability: z.enum(AVAILABILITY) });

export const profileInput = z.object({
  fullName: userFields.fullName,
  phone: indianPhone.nullable().optional(),
  locale: z.enum(['en', 'hi', 'mr']),
});
export type ProfileInput = z.input<typeof profileInput>;

export const changePasswordInput = z
  .object({
    current: z.string().min(1, 'Enter your current password'),
    next: z
      .string()
      .min(10, 'Use at least 10 characters')
      .max(128)
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use letters and at least one number'),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: 'Passwords do not match', path: ['confirm'] })
  .refine((v) => v.next !== v.current, { message: 'Pick a password you have not used here', path: ['next'] });

/** Temporary password shown once to the admin who created the user (dev and first login). */
const cryptoRand = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

export function generateTempPassword(rand: () => number = cryptoRand): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(rand() * alphabet.length)];
  for (let i = 0; i < 3; i++) out += digits[Math.floor(rand() * digits.length)];
  return out;
}
