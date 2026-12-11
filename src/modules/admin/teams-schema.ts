import { z } from 'zod';
import { teamKind } from '@/db/schema/enums';

export const TEAM_KINDS = teamKind.enumValues;
export const TEAM_KIND_LABELS: Record<(typeof TEAM_KINDS)[number], string> = {
  management: 'Management',
  sales: 'Sales',
  presales: 'Pre-sales',
  calling: 'Calling floor',
  leasing: 'Leasing',
  projects: 'New projects',
  accounts: 'Accounts',
  content: 'Content',
  front_desk: 'Front desk',
};

export const teamInput = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(2, 'Enter a team name').max(80),
    kind: z.enum(TEAM_KINDS),
    branchId: z.uuid().nullable().optional(),
    leadUserId: z.uuid().nullable().optional(),
    memberIds: z.array(z.uuid()).max(500).default([]),
  })
  .refine((v) => !v.leadUserId || v.memberIds.includes(v.leadUserId), {
    message: 'The team lead must be a member of the team',
    path: ['leadUserId'],
  });
export type TeamInput = z.input<typeof teamInput>;
