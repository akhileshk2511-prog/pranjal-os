import 'server-only';
import { eq } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { menus } from '@/db/schema';
import { SITE_NAV } from '@/components/site/site-header';
import { DEFAULT_FOOTER } from '@/components/site/site-footer';
import type { FooterColumn, MenuLink } from './schema';

/** Current menus for the editor, falling back to the built-in links so the editor starts from what visitors see. */
export async function menusForEdit(tx: Tx): Promise<{ header: MenuLink[]; footer: FooterColumn[]; edited: { header: boolean; footer: boolean } }> {
  const rows = await tx.select({ key: menus.key, items: menus.items }).from(menus).where(eq(menus.locale, 'en'));
  const h = rows.find((r) => r.key === 'header');
  const f = rows.find((r) => r.key === 'footer');
  return {
    header: h?.items.length ? h.items.map((i) => ({ label: i.label, href: i.href })) : SITE_NAV.map((n) => ({ label: n.label, href: n.href })),
    footer: f?.items.length ? f.items.map((c) => ({ title: c.label, links: c.children ?? [] })) : DEFAULT_FOOTER.map((c) => ({ title: c.title, links: [...c.links] })),
    edited: { header: Boolean(h?.items.length), footer: Boolean(f?.items.length) },
  };
}
