'use server';
import { updateTag } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { menus } from '@/db/schema';
import { action } from '@/lib/action';
import { MENUS_TAG } from './public';
import { saveMenuInput } from './schema';

export const saveMenu = action(
  { module: 'cms', perm: 'edit', input: saveMenuInput, audit: { action: 'update', entityType: 'menus' } },
  async ({ tx, session, input, setAudit }) => {
    const items = input.key === 'header' ? input.items : input.items.map((c) => ({ label: c.label, href: c.href, children: c.children }));
    const [existing] = await tx.select({ id: menus.id }).from(menus).where(and(eq(menus.key, input.key), eq(menus.locale, 'en'))).limit(1);
    if (existing) await tx.update(menus).set({ items, updatedAt: new Date(), updatedBy: session.userId }).where(eq(menus.id, existing.id));
    else await tx.insert(menus).values({ organisationId: session.orgId, key: input.key, locale: 'en', items, createdBy: session.userId, updatedBy: session.userId });
    setAudit({ entityId: existing?.id ?? null, summary: `Saved the ${input.key} menu` });
    updateTag(MENUS_TAG);
    return { key: input.key, count: items.length };
  },
);
