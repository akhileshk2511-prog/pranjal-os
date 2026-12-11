import 'server-only';
import { eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { organisations } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { DAYS, type WorkingHours } from './org-schema';

export interface OrgProfile {
  id: string;
  name: string;
  legalName: string | null;
  address: string | null;
  reraNumber: string | null;
  gstin: string | null;
  timezone: string;
  workingHours: WorkingHours;
}

export const DEFAULT_HOURS: WorkingHours = Object.fromEntries(
  DAYS.map((d) => [d, d === 'sun' ? null : { open: '10:00', close: '19:30' }]),
) as WorkingHours;

export async function getOrgProfile(session: Session): Promise<OrgProfile> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [org] = await tx.select().from(organisations).where(eq(organisations.id, session.orgId)).limit(1);
    if (!org) throw new Error('Organisation not found');
    const s = org.settings as { address?: string | null; workingHours?: WorkingHours };
    return {
      id: org.id,
      name: org.name,
      legalName: org.legalName,
      address: s.address ?? null,
      reraNumber: org.reraNumber,
      gstin: org.gstin,
      timezone: org.timezone,
      workingHours: { ...DEFAULT_HOURS, ...(s.workingHours ?? {}) },
    };
  });
}
