// Site menus (F12.7): header links and footer columns. Pure.
import { z } from 'zod';
import { isSafeHref } from '../blocks/registry';

const href = z.string().trim().min(1, 'Add a link').max(500).refine((v) => isSafeHref(v), 'Use a site path like /rent or an https:// address');
const link = z.object({ label: z.string().trim().min(1, 'Add a label').max(60), href });

export const MENU_KEYS = ['header', 'footer'] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

export const saveMenuInput = z.discriminatedUnion('key', [
  z.object({ key: z.literal('header'), items: z.array(link).max(9, 'Keep the header to 9 links or fewer') }),
  z.object({
    key: z.literal('footer'),
    items: z.array(z.object({ label: z.string().trim().min(1).max(60), href: z.string().max(500).default(''), children: z.array(link).max(12) })).max(5, 'Up to 5 footer columns'),
  }),
]);
export type SaveMenuInput = z.input<typeof saveMenuInput>;

export interface MenuLink {
  label: string;
  href: string;
}
export interface FooterColumn {
  title: string;
  links: MenuLink[];
}
