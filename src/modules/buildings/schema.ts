import { z } from 'zod';

export const CERT_STATUS = ['received', 'partial', 'pending', 'not_applicable', 'unknown'] as const;
export const CERT_LABELS: Record<(typeof CERT_STATUS)[number], string> = {
  received: 'Received', partial: 'Partial', pending: 'Pending', not_applicable: 'Not applicable', unknown: 'Not known',
};

const optText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const currentYear = new Date().getFullYear();

export const buildingInput = z.object({
  name: z.string().trim().min(2, 'Enter the building or society name').max(120),
  microMarketId: z.uuid('Pick a micro-market'),
  developerId: z.uuid().nullish(),
  address: optText(300),
  landmark: optText(120),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode has 6 digits').optional().or(z.literal('')).transform((v) => v || null),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  yearBuilt: z.number().int().min(1900, 'Check the year').max(currentYear + 6, 'Check the year').nullish(),
  totalFloors: z.number().int().min(1).max(150).nullish(),
  wings: z.array(z.string().trim().min(1).max(10)).max(20).default([]),
  unitsCount: z.number().int().min(1).max(5000).nullish(),
  ocStatus: z.enum(CERT_STATUS).default('unknown'),
  ccStatus: z.enum(CERT_STATUS).default('unknown'),
  societyRegistered: z.boolean().nullish(),
  amenityKeys: z.array(z.string().max(40)).max(60).default([]),
  description: optText(4000),
  isPublished: z.boolean().default(false),
});
export type BuildingInput = z.input<typeof buildingInput>;

export const buildingUpdate = buildingInput.extend({ id: z.uuid() });
export const idInput = z.object({ id: z.uuid() });
