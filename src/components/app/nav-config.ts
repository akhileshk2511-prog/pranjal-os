// Admin sidebar nav tree (sitemap.md 2.1). Plain data so it can be filtered on the server and sent to the client.
import type { AppModule } from '@/lib/auth/types';

export type IconName =
  | 'home' | 'inbox' | 'tasks' | 'calendar' | 'leads' | 'pipeline' | 'calling' | 'visits' | 'walkins' | 'deals'
  | 'contacts' | 'listings' | 'buildings' | 'owners' | 'projects' | 'matches' | 'leases' | 'deposits' | 'keys'
  | 'maintenance' | 'bookings' | 'payments' | 'commissions' | 'invoices' | 'expenses' | 'campaigns' | 'automations'
  | 'broadcasts' | 'segments' | 'templates' | 'ads' | 'reviews' | 'pages' | 'posts' | 'areas' | 'media' | 'forms'
  | 'menus' | 'redirects' | 'site' | 'cobrokers' | 'channel' | 'dashboards' | 'reports' | 'insights' | 'settings'
  | 'integrations' | 'playground' | 'help';

export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  /** Module checked with can(session, module, 'view'). Omit for items everyone sees. */
  module?: AppModule;
  /** Milestone that delivered the screen (internal bookkeeping, not shown). */
  milestone: string;
  /** G then this key navigates here. */
  goKey?: string;
  devOnly?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
  bottom?: boolean;
}

export const NAV: NavGroup[] = [
  {
    id: 'today',
    label: 'Today',
    items: [
      { label: 'My day', href: '/app', icon: 'home', milestone: 'M14', goKey: 'd' },
      { label: 'Inbox', href: '/app/inbox', icon: 'inbox', module: 'inbox', milestone: 'M7', goKey: 'i' },
      { label: 'Tasks', href: '/app/tasks', icon: 'tasks', module: 'tasks', milestone: 'M4', goKey: 't' },
      { label: 'Calendar', href: '/app/calendar', icon: 'calendar', module: 'tasks', milestone: 'M4' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    items: [
      { label: 'Leads', href: '/app/leads', icon: 'leads', module: 'leads', milestone: 'M4', goKey: 'l' },
      { label: 'Pipeline', href: '/app/pipeline', icon: 'pipeline', module: 'leads', milestone: 'M4', goKey: 'p' },
      { label: 'Calling floor', href: '/app/calling', icon: 'calling', module: 'calls', milestone: 'M6', goKey: 'c' },
      { label: 'Calling lists', href: '/app/call-queues', icon: 'calling', module: 'call_queues', milestone: 'M6' },
      { label: 'Visits', href: '/app/visits', icon: 'visits', module: 'visits', milestone: 'M8', goKey: 'v' },
      { label: 'Walk-ins', href: '/app/walk-ins', icon: 'walkins', module: 'walk_ins', milestone: 'M8' },
      { label: 'Deals', href: '/app/deals', icon: 'deals', module: 'deals', milestone: 'M10' },
      { label: 'Contacts', href: '/app/contacts', icon: 'contacts', module: 'contacts', milestone: 'M4' },
    ],
  },
  {
    id: 'properties',
    label: 'Properties',
    items: [
      { label: 'Listings', href: '/app/listings', icon: 'listings', module: 'listings', milestone: 'M2', goKey: 's' },
      { label: 'Buildings', href: '/app/buildings', icon: 'buildings', module: 'buildings', milestone: 'M2' },
      { label: 'Owners and landlords', href: '/app/owners', icon: 'owners', module: 'owners', milestone: 'M2', goKey: 'o' },
      { label: 'New projects', href: '/app/projects', icon: 'projects', module: 'projects', milestone: 'M10' },
      { label: 'Matches', href: '/app/matches', icon: 'matches', module: 'matching', milestone: 'M2' },
      { label: 'Leases', href: '/app/leases', icon: 'leases', module: 'leases', milestone: 'M9' },
      { label: 'Deposits', href: '/app/deposits', icon: 'deposits', module: 'deposits', milestone: 'M9' },
      { label: 'Keys', href: '/app/keys', icon: 'keys', module: 'keys', milestone: 'M9' },
      { label: 'Inspections', href: '/app/inspections', icon: 'forms', module: 'leases', milestone: 'M9' },
      { label: 'Maintenance', href: '/app/maintenance', icon: 'maintenance', module: 'maintenance', milestone: 'M9' },
    ],
  },
  {
    id: 'money',
    label: 'Money',
    items: [
      { label: 'Bookings', href: '/app/bookings', icon: 'bookings', module: 'bookings', milestone: 'M10' },
      { label: 'Payments and demands', href: '/app/payments', icon: 'payments', module: 'payments', milestone: 'M10' },
      { label: 'Commissions', href: '/app/commissions', icon: 'commissions', module: 'commissions', milestone: 'M10' },
      { label: 'Invoices', href: '/app/invoices', icon: 'invoices', module: 'invoices', milestone: 'M10' },
      { label: 'Expenses', href: '/app/expenses', icon: 'expenses', module: 'expenses', milestone: 'M10' },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    items: [
      { label: 'Campaigns', href: '/app/campaigns', icon: 'campaigns', module: 'campaigns', milestone: 'M5' },
      { label: 'Automations', href: '/app/automations', icon: 'automations', module: 'automation', milestone: 'M11' },
      { label: 'Broadcasts', href: '/app/broadcasts', icon: 'broadcasts', module: 'broadcasts', milestone: 'M7' },
      { label: 'Email campaigns', href: '/app/email-campaigns', icon: 'broadcasts', module: 'broadcasts', milestone: 'M7' },
      { label: 'Segments', href: '/app/segments', icon: 'segments', module: 'segments', milestone: 'M11' },
      { label: 'Templates', href: '/app/templates', icon: 'templates', module: 'templates', milestone: 'M7' },
      { label: 'ROI and ad spend', href: '/app/marketing/roi', icon: 'ads', module: 'ads', milestone: 'M11' },
      { label: 'Reviews', href: '/app/reviews', icon: 'reviews', module: 'campaigns', milestone: 'M11' },
    ],
  },
  {
    id: 'website',
    label: 'Website',
    items: [
      { label: 'Pages', href: '/app/cms/pages', icon: 'pages', module: 'cms', milestone: 'M12' },
      { label: 'Blog and guides', href: '/app/cms/posts', icon: 'posts', module: 'cms', milestone: 'M12' },
      { label: 'Areas', href: '/app/cms/areas', icon: 'areas', module: 'cms', milestone: 'M3' },
      { label: 'Media', href: '/app/cms/media', icon: 'media', module: 'media', milestone: 'M12' },
      { label: 'Forms', href: '/app/cms/forms', icon: 'forms', module: 'cms', milestone: 'M12' },
      { label: 'Menus', href: '/app/cms/menus', icon: 'menus', module: 'cms', milestone: 'M12' },
      { label: 'Redirects', href: '/app/cms/redirects', icon: 'redirects', module: 'cms', milestone: 'M12' },
      { label: 'Site settings', href: '/app/cms/settings', icon: 'site', module: 'cms', milestone: 'M12' },
    ],
  },
  {
    id: 'partners',
    label: 'Partners',
    items: [
      { label: 'Co-brokers', href: '/app/partners/co-brokers', icon: 'cobrokers', module: 'partners', milestone: 'M13' },
      { label: 'Channel partners', href: '/app/partners/channel', icon: 'channel', module: 'partners', milestone: 'M13' },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    items: [
      { label: 'Dashboards', href: '/app/dashboard', icon: 'dashboards', module: 'dashboards', milestone: 'M14' },
      { label: 'Reports', href: '/app/reports', icon: 'reports', module: 'reports', milestone: 'M14', goKey: 'r' },
      { label: 'Ask', href: '/app/ask', icon: 'insights', module: 'leads', milestone: 'M15' },
      { label: 'Market insights', href: '/app/insights', icon: 'insights', module: 'reports', milestone: 'M14' },
    ],
  },
  {
    id: 'admin',
    label: 'Admin',
    bottom: true,
    items: [
      { label: 'Settings', href: '/app/settings', icon: 'settings', module: 'settings', milestone: 'M1' },
      { label: 'Integrations', href: '/app/settings/integrations', icon: 'integrations', module: 'integrations', milestone: 'M5' },
      { label: 'Playground', href: '/app/dev/playground', icon: 'playground', module: 'integrations', milestone: 'M5', devOnly: true },
      { label: 'Help', href: '/app/help', icon: 'help', milestone: 'M16' },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);

/** G then key navigation map, derived from the nav tree. */
export const GO_KEYS: Record<string, { href: string; label: string }> = Object.fromEntries(
  ALL_NAV_ITEMS.filter((i) => i.goKey).map((i) => [i.goKey as string, { href: i.href, label: i.label }]),
);

export function findNavItem(href: string): NavItem | undefined {
  return ALL_NAV_ITEMS.find((i) => i.href === href);
}
