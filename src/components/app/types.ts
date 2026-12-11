import type { NavGroup } from './nav-config';

export interface ShellUser {
  id: string;
  availability: 'available' | 'away' | 'on_leave' | 'offline';
  fullName: string;
  email: string;
  roleName: string;
  orgName: string;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
}

export interface ShellData {
  user: ShellUser;
  nav: NavGroup[];
  /** Palette action ids the session may run. */
  actionIds: string[];
  sidebarCollapsed: boolean;
}
