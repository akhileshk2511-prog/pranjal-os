'use server';
import { eq } from 'drizzle-orm';
import { organisations } from '@/db/schema';
import { action } from '@/lib/action';
import { diff } from '@/lib/audit';
import { orgProfileInput } from './org-schema';

export const updateOrgProfile = action(
  { module: 'settings', perm: 'edit', input: orgProfileInput, audit: { action: 'update', entityType: 'organisations' } },
  async ({ tx, session, input, setAudit }) => {
    const [before] = await tx.select().from(organisations).where(eq(organisations.id, session.orgId)).limit(1);
    if (!before) throw new Error('Organisation not found');
    const settings = { ...(before.settings ?? {}), address: input.address ?? null, workingHours: input.workingHours };
    const next = { name: input.name, legalName: input.legalName ?? null, reraNumber: input.reraNumber ?? null, gstin: input.gstin ?? null, timezone: input.timezone };
    await tx.update(organisations).set({ ...next, settings }).where(eq(organisations.id, session.orgId));
    setAudit({
      entityId: session.orgId,
      summary: 'Updated organisation profile',
      changes: diff(
        { ...before, address: (before.settings as { address?: string }).address ?? null, workingHours: (before.settings as { workingHours?: unknown }).workingHours ?? null },
        { ...next, address: settings.address, workingHours: settings.workingHours },
      ),
    });
    return { id: session.orgId };
  },
);
