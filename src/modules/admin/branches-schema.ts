import { z } from 'zod';

const opt = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable().optional();

export const branchInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, 'Enter a branch name').max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,12}$/, 'Use 2 to 12 letters, numbers or hyphens, like AW-01'),
  address: opt(400),
  phone: opt(20),
  isHeadOffice: z.boolean().default(false),
});
export type BranchInput = z.input<typeof branchInput>;

export const idInput = z.object({ id: z.uuid() });
