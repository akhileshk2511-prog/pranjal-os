import { z } from 'zod';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABELS: Record<Day, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM, for example 10:00');
export const dayHours = z
  .object({ open: hhmm, close: hhmm })
  .refine((v) => v.open < v.close, { message: 'Closing time must be after opening time', path: ['close'] })
  .nullable();
export const workingHoursSchema = z.object(Object.fromEntries(DAYS.map((d) => [d, dayHours])) as Record<Day, typeof dayHours>);
export type WorkingHours = z.infer<typeof workingHoursSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/** GSTIN: 15 chars, state code + PAN + entity + Z + checksum. Optional until Pranjal confirms. */
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const orgProfileInput = z.object({
  name: z.string().trim().min(2, 'Enter the organisation name').max(120),
  legalName: optionalText(160),
  address: optionalText(400),
  reraNumber: optionalText(40),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || GSTIN_RE.test(v), 'GSTIN looks wrong. It has 15 characters, like 27ABCDE1234F1Z5')
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  timezone: z.string().min(3).max(64),
  workingHours: workingHoursSchema,
});
export type OrgProfileInput = z.input<typeof orgProfileInput>;

export const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'Asia/Singapore'] as const;
