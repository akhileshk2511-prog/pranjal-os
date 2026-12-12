import 'server-only';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { PALETTE_ACTIONS } from '@/lib/shortcuts/registry';
import { NAV, type NavGroup } from './nav-config';
import { NAV_ITEM_KEYS } from '@/i18n/nav-keys';
import type { ShellData } from './types';

/** Filters the nav tree for a session. Hidden groups are not rendered (not greyed). */
export function navForSession(session: Session): NavGroup[] {
  const dev = process.env.NODE_ENV !== 'production';
  return NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (!i.devOnly || dev) && (!i.module || can(session, i.module, 'view'))),
  })).filter((g) => g.items.length > 0);
}

/** Swaps nav labels for the user's language. `t` returns the translation for a nav.* key, or null when missing. */
function localizeNav(groups: NavGroup[], t?: (key: string) => string | null): NavGroup[] {
  if (!t) return groups;
  return groups.map((g) => ({
    ...g,
    label: t(`groups.${g.id}`) ?? g.label,
    items: g.items.map((i) => {
      const key = NAV_ITEM_KEYS[i.href];
      return key ? { ...i, label: t(key) ?? i.label } : i;
    }),
  }));
}

export function buildShellData(
  session: Session,
  sidebarCollapsed: boolean,
  availability: ShellData['user']['availability'] = 'available',
  t?: (key: string) => string | null,
): ShellData {
  return {
    user: {
      id: session.userId,
      availability,
      fullName: session.fullName,
      email: session.email,
      roleName: session.roleName,
      orgName: session.orgName,
      avatarUrl: session.avatarUrl,
      isSuperAdmin: session.isSuperAdmin,
    },
    nav: localizeNav(navForSession(session), t),
    actionIds: PALETTE_ACTIONS.filter((a) => !a.perm || can(session, a.perm.module, a.perm.action)).map((a) => a.id),
    sidebarCollapsed,
  };
}
