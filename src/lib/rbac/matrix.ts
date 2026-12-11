// Default permission matrix per system role. Seeded into role_permissions and field_permissions.
// Pure data: safe to import from client and server.
import type { AppModule, DataScope, PermAction, PermissionMap, RoleKey } from '@/lib/auth/types';

export const ALL_MODULES: AppModule[] = [
  'leads', 'contacts', 'owners', 'listings', 'properties', 'buildings', 'projects', 'units', 'matching',
  'calls', 'call_queues', 'inbox', 'templates', 'broadcasts', 'tasks', 'visits', 'walk_ins',
  'leases', 'deposits', 'keys', 'maintenance', 'deals', 'bookings', 'payments', 'commissions', 'invoices',
  'expenses', 'partners', 'campaigns', 'routing', 'automation', 'segments', 'ads', 'cms', 'media',
  'reports', 'dashboards', 'targets', 'settings', 'users', 'roles', 'audit', 'integrations', 'api_keys', 'ai',
];
export const ALL_ACTIONS: PermAction[] = ['view', 'create', 'edit', 'delete', 'export', 'import', 'approve', 'assign'];

const CRM: AppModule[] = [
  'leads', 'contacts', 'owners', 'matching', 'calls', 'call_queues', 'inbox', 'templates', 'broadcasts',
  'tasks', 'visits', 'walk_ins', 'deals', 'partners', 'campaigns', 'routing', 'automation', 'segments', 'ads',
];
const PMS: AppModule[] = ['listings', 'properties', 'buildings', 'projects', 'units', 'leases', 'deposits', 'keys', 'maintenance'];
const FINANCE: AppModule[] = ['bookings', 'payments', 'commissions', 'invoices', 'expenses', 'deposits'];
const ANALYTICS: AppModule[] = ['reports', 'dashboards', 'targets'];

type Grant = [AppModule[], PermAction[], DataScope];

function build(grants: Grant[]): PermissionMap {
  const rank: Record<DataScope, number> = { own: 0, team: 1, branch: 2, all: 3 };
  const map: PermissionMap = {};
  for (const [mods, acts, scope] of grants) {
    for (const m of mods) {
      const entry = (map[m] ??= {});
      for (const a of acts) {
        const prev = entry[a];
        if (!prev || rank[scope] > rank[prev]) entry[a] = scope;
      }
    }
  }
  return map;
}

const everything: Grant[] = [[ALL_MODULES, ALL_ACTIONS, 'all']];

export const DEFAULT_PERMISSIONS: Record<RoleKey, PermissionMap> = {
  director: build(everything),
  super_admin: build(everything),
  sales_manager: build([
    [CRM, ['view', 'create', 'edit', 'assign', 'export', 'import', 'approve'], 'team'],
    [CRM, ['delete'], 'team'],
    [PMS, ['view'], 'all'],
    [PMS, ['create', 'edit', 'export', 'import', 'assign'], 'team'],
    [['bookings', 'payments', 'commissions', 'invoices'], ['view'], 'team'],
    [ANALYTICS, ['view', 'export'], 'team'],
    [['targets'], ['create', 'edit'], 'team'],
    [['users'], ['view'], 'all'],
    [['audit'], ['view'], 'team'],
    [['ai'], ['view', 'create'], 'all'],
    [['media'], ['view', 'create'], 'all'],
  ]),
  agent: build([
    [['leads', 'contacts', 'owners', 'calls', 'tasks', 'visits', 'deals', 'inbox', 'walk_ins'], ['view', 'create', 'edit'], 'own'],
    [['matching', 'templates', 'call_queues'], ['view'], 'all'],
    [PMS, ['view'], 'all'],
    [['listings', 'properties', 'buildings', 'leases', 'keys', 'maintenance'], ['create', 'edit'], 'own'],
    [['partners'], ['view'], 'all'],
    [['dashboards', 'targets', 'reports'], ['view'], 'own'],
    [['ai'], ['view', 'create'], 'own'],
    [['media'], ['view', 'create'], 'all'],
    [['users'], ['view'], 'all'],
  ]),
  caller: build([
    [['leads', 'calls', 'tasks'], ['view', 'create', 'edit'], 'own'],
    [['contacts', 'call_queues', 'inbox'], ['view'], 'own'],
    [['visits'], ['view', 'create'], 'own'],
    [['listings', 'matching', 'templates', 'buildings', 'projects'], ['view'], 'all'],
    [['dashboards', 'targets'], ['view'], 'own'],
    [['ai'], ['view'], 'own'],
    [['users'], ['view'], 'all'],
  ]),
  front_desk: build([
    [['walk_ins'], ['view', 'create', 'edit'], 'branch'],
    [['leads', 'contacts'], ['view', 'create'], 'branch'],
    [['visits'], ['view', 'create'], 'branch'],
    [['tasks'], ['view', 'create'], 'own'],
    [['listings', 'matching', 'buildings', 'projects', 'keys'], ['view'], 'all'],
    [['keys'], ['edit'], 'branch'],
    [['users'], ['view'], 'all'],
  ]),
  accounts: build([
    [FINANCE, ALL_ACTIONS, 'all'],
    [['deals', 'leases', 'listings', 'owners', 'contacts'], ['view'], 'all'],
    [['deals', 'leases'], ['export'], 'all'],
    [ANALYTICS, ['view', 'export'], 'all'],
    [['users'], ['view'], 'all'],
    [['audit'], ['view'], 'all'],
  ]),
  // Content editors publish website content and never see CRM data.
  content_editor: build([
    [['cms', 'media'], ALL_ACTIONS.filter((a) => a !== 'assign'), 'all'],
    [['dashboards'], ['view'], 'own'],
  ]),
};

export type FieldAccess = 'hidden' | 'masked' | 'read' | 'edit';
/** entity -> field -> access. Fields not listed are fully readable (subject to module permission). */
export type FieldRules = Record<string, Record<string, FieldAccess>>;

const PHONE_FIELDS: FieldRules = {
  contacts: {
    primaryPhone: 'masked', phoneNormalized: 'hidden', altPhones: 'hidden', whatsappPhone: 'masked',
    primaryEmail: 'masked', altEmails: 'hidden',
  },
};

export const DEFAULT_FIELD_RULES: Record<RoleKey, FieldRules> = {
  director: {},
  super_admin: {},
  sales_manager: {},
  agent: {},
  caller: PHONE_FIELDS,
  front_desk: {},
  accounts: {},
  content_editor: { ...PHONE_FIELDS },
};

export const ROLE_META: Record<RoleKey, { name: string; description: string; defaultScope: DataScope }> = {
  director: { name: 'Director', description: 'Full access to everything in the organisation', defaultScope: 'all' },
  sales_manager: { name: 'Sales manager', description: 'Runs a team: leads, pipeline, routing, team reports', defaultScope: 'team' },
  agent: { name: 'Agent', description: 'Own leads, visits and deals; all listings', defaultScope: 'own' },
  caller: { name: 'Caller', description: 'Calling floor: own queue, masked numbers, no exports', defaultScope: 'own' },
  front_desk: { name: 'Front desk', description: 'Walk-ins, quick lead capture, keys', defaultScope: 'branch' },
  accounts: { name: 'Accounts', description: 'Bookings, payments, commissions, invoices, deposits', defaultScope: 'all' },
  content_editor: { name: 'Content editor', description: 'Website pages, blog and media. No CRM data', defaultScope: 'all' },
  super_admin: { name: 'Super admin (The Plugin)', description: 'Platform administrator', defaultScope: 'all' },
};
