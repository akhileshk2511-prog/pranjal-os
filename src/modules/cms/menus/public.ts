// Public menus, cached for days and expired by the menu editor (tag site:menus).
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { menus } from '@/db/schema';
import { siteOrgId } from '@/modules/site/org';
import type { FooterColumn, MenuLink } from './schema';

export const MENUS_TAG = 'site:menus';

/** null for a menu nobody has edited yet: the site keeps its built-in links. */
export async function getSiteMenus(): Promise<{ header: MenuLink[] | null; footer: FooterColumn[] | null }> {
  'use cache';
  cacheLife('days');
  cacheTag(MENUS_TAG);
  const orgId = await siteOrgId();
  const rows = await withOrg({ orgId }, (tx) => tx.select({ key: menus.key, items: menus.items }).from(menus).where(and(eq(menus.locale, 'en'))));
  const header = rows.find((r) => r.key === 'header');
  const footer = rows.find((r) => r.key === 'footer');
  return {
    header: header && header.items.length ? header.items.map((i) => ({ label: i.label, href: i.href })) : null,
    footer: footer && footer.items.length ? footer.items.map((c) => ({ title: c.label, links: (c.children ?? []).map((l) => ({ label: l.label, href: l.href })) })) : null,
  };
}
