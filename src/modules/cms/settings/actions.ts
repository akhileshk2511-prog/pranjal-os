'use server';
import { updateTag } from 'next/cache';
import { eq } from 'drizzle-orm';
import { siteSettings } from '@/db/schema';
import { action } from '@/lib/action';
import { SETTINGS_TAG } from './public';
import { saveSettingsInput } from './schema';

export const saveSiteSettings = action(
  { module: 'cms', perm: 'edit', input: saveSettingsInput, audit: { action: 'update', entityType: 'site_settings' } },
  async ({ tx, session, input, setAudit }) => {
    const [existing] = await tx.select({ id: siteSettings.id, value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, input.key)).limit(1);
    if (existing) await tx.update(siteSettings).set({ value: input.value, updatedAt: new Date(), updatedBy: session.userId }).where(eq(siteSettings.id, existing.id));
    else await tx.insert(siteSettings).values({ organisationId: session.orgId, key: input.key, value: input.value, createdBy: session.userId, updatedBy: session.userId });
    setAudit({ entityId: existing?.id ?? null, summary: `Saved ${input.key} settings`, changes: { [input.key]: { from: existing?.value ?? null, to: input.value } } });
    updateTag(SETTINGS_TAG);
    return { key: input.key };
  },
);
