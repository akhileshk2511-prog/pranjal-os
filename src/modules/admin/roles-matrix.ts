// Pure logic for the roles and permissions screen. Safe on client and server; unit tested.
import { z } from 'zod';
import type { AppModule, DataScope, FieldAccessLevel, FieldRuleMap, PermAction, PermissionMap } from '@/lib/auth/types';
import { ALL_ACTIONS, ALL_MODULES } from '@/lib/rbac/matrix';

/** Matrix rows grouped like the sidebar. Every module appears exactly once. */
export const MODULE_GROUPS: { label: string; modules: AppModule[] }[] = [
  { label: 'Today', modules: ['inbox', 'tasks'] },
  { label: 'Sales', modules: ['leads', 'contacts', 'calls', 'call_queues', 'visits', 'walk_ins', 'deals', 'matching'] },
  { label: 'Properties', modules: ['listings', 'properties', 'buildings', 'owners', 'projects', 'units', 'leases', 'deposits', 'keys', 'maintenance'] },
  { label: 'Money', modules: ['bookings', 'payments', 'commissions', 'invoices', 'expenses'] },
  { label: 'Marketing', modules: ['campaigns', 'templates', 'broadcasts', 'automation', 'segments', 'ads', 'partners', 'routing'] },
  { label: 'Website', modules: ['cms', 'media'] },
  { label: 'Insights', modules: ['reports', 'dashboards', 'targets', 'ai'] },
  { label: 'Admin', modules: ['settings', 'users', 'roles', 'audit', 'integrations', 'api_keys'] },
];

export const MODULE_LABELS: Partial<Record<AppModule, string>> = {
  call_queues: 'Call queues',
  walk_ins: 'Walk-ins',
  api_keys: 'API keys',
  cms: 'Website pages (CMS)',
  ai: 'AI assistant',
  matching: 'Matches',
  calls: 'Calls',
};

export function moduleLabel(m: AppModule): string {
  return MODULE_LABELS[m] ?? m.charAt(0).toUpperCase() + m.slice(1).replace(/_/g, ' ');
}

export const SCOPE_OPTIONS = ['none', 'own', 'team', 'branch', 'all'] as const;
export type ScopeOption = (typeof SCOPE_OPTIONS)[number];
export const FIELD_ACCESS_OPTIONS: FieldAccessLevel[] = ['hidden', 'masked', 'read', 'edit'];

/** Sensitive fields that can carry a rule. Field keys match Drizzle row keys. */
export const FIELD_CATALOGUE: { entity: string; entityLabel: string; field: string; label: string }[] = [
  { entity: 'contacts', entityLabel: 'Contacts', field: 'primaryPhone', label: 'Primary phone' },
  { entity: 'contacts', entityLabel: 'Contacts', field: 'whatsappPhone', label: 'WhatsApp number' },
  { entity: 'contacts', entityLabel: 'Contacts', field: 'altPhones', label: 'Other phones' },
  { entity: 'contacts', entityLabel: 'Contacts', field: 'phoneNormalized', label: 'Phone (search key)' },
  { entity: 'contacts', entityLabel: 'Contacts', field: 'primaryEmail', label: 'Primary email' },
  { entity: 'contacts', entityLabel: 'Contacts', field: 'altEmails', label: 'Other emails' },
  { entity: 'properties', entityLabel: 'Properties', field: 'unitNumber', label: 'Unit number' },
  { entity: 'properties', entityLabel: 'Properties', field: 'keysLocation', label: 'Keys location' },
  { entity: 'listings', entityLabel: 'Listings', field: 'internalNotes', label: 'Internal notes' },
  { entity: 'listings', entityLabel: 'Listings', field: 'depositPaise', label: 'Deposit asked' },
  { entity: 'deals', entityLabel: 'Deals', field: 'valuePaise', label: 'Deal value' },
  { entity: 'leases', entityLabel: 'Leases', field: 'depositPaise', label: 'Deposit amount' },
];

const SCOPE_RANK: Record<DataScope, number> = { own: 0, team: 1, branch: 2, all: 3 };

export const permissionMatrixSchema = z
  .record(z.string(), z.record(z.string(), z.enum(['own', 'team', 'branch', 'all'])))
  .superRefine((m, ctx) => {
    for (const [mod, acts] of Object.entries(m)) {
      if (!(ALL_MODULES as string[]).includes(mod)) {
        ctx.addIssue({ code: 'custom', message: `Unknown module ${mod}`, path: [mod] });
        continue;
      }
      for (const [act, scope] of Object.entries(acts)) {
        if (!(ALL_ACTIONS as string[]).includes(act)) {
          ctx.addIssue({ code: 'custom', message: `Unknown action ${act}`, path: [mod, act] });
          continue;
        }
        if (act === 'view') continue;
        // Any other action needs view, at a scope at least as wide.
        const view = acts.view;
        if (!view) {
          ctx.addIssue({ code: 'custom', message: `${moduleLabel(mod as AppModule)}: ${act} needs view access too`, path: [mod, act] });
        } else if (SCOPE_RANK[scope] > SCOPE_RANK[view]) {
          ctx.addIssue({ code: 'custom', message: `${moduleLabel(mod as AppModule)}: ${act} cannot be wider than view`, path: [mod, act] });
        }
      }
    }
  });

export const fieldRulesSchema = z
  .array(z.object({ entity: z.string().min(1).max(60), field: z.string().min(1).max(60), access: z.enum(['hidden', 'masked', 'read', 'edit']) }))
  .max(200)
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const k = `${r.entity}.${r.field}`;
      if (seen.has(k)) ctx.addIssue({ code: 'custom', message: `${k} is listed twice`, path: [i] });
      seen.add(k);
    });
  });

export type FieldRuleRow = z.infer<typeof fieldRulesSchema>[number];

export const saveRoleSchema = z.object({
  roleId: z.uuid(),
  name: z.string().trim().min(2, 'Name is too short').max(60),
  description: z.string().trim().max(200).optional().default(''),
  permissions: permissionMatrixSchema,
  fieldRules: fieldRulesSchema,
});

export const cloneRoleSchema = z.object({
  sourceRoleId: z.uuid(),
  name: z.string().trim().min(2, 'Name is too short').max(60),
});

export const deleteRoleSchema = z.object({ roleId: z.uuid() });

/** Turn a role name into a stable key for custom roles. */
export function roleKeyFromName(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return `custom_${base || 'role'}`;
}

/** Flat list of "module.action" -> scope for diffing and storage. */
export function flattenPermissions(m: PermissionMap): Record<string, DataScope> {
  const out: Record<string, DataScope> = {};
  for (const [mod, acts] of Object.entries(m)) {
    for (const [act, scope] of Object.entries(acts ?? {})) {
      if (scope) out[`${mod}.${act}`] = scope;
    }
  }
  return out;
}

export type ScopeChanges = Record<string, { from: DataScope | 'none'; to: DataScope | 'none' }>;

/** Changes between two matrices, keyed "module.action". */
export function diffPermissions(before: PermissionMap, after: PermissionMap): ScopeChanges {
  const a = flattenPermissions(before);
  const b = flattenPermissions(after);
  const out: ScopeChanges = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const from = a[k] ?? 'none';
    const to = b[k] ?? 'none';
    if (from !== to) out[k] = { from, to };
  }
  return out;
}

export type FieldChanges = Record<string, { from: FieldAccessLevel | 'default'; to: FieldAccessLevel | 'default' }>;

export function rulesToMap(rows: FieldRuleRow[]): FieldRuleMap {
  const map: FieldRuleMap = {};
  for (const r of rows) (map[r.entity] ??= {})[r.field] = r.access;
  return map;
}

export function diffFieldRules(before: FieldRuleRow[], after: FieldRuleRow[]): FieldChanges {
  const a = new Map(before.map((r) => [`${r.entity}.${r.field}`, r.access]));
  const b = new Map(after.map((r) => [`${r.entity}.${r.field}`, r.access]));
  const out: FieldChanges = {};
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const from = a.get(k) ?? 'default';
    const to = b.get(k) ?? 'default';
    if (from !== to) out[`field:${k}`] = { from, to };
  }
  return out;
}

/** Set one cell. Lowering view also lowers any wider action so the matrix stays valid. */
export function setCell(m: PermissionMap, mod: AppModule, act: PermAction, value: ScopeOption): PermissionMap {
  const next: PermissionMap = { ...m, [mod]: { ...(m[mod] ?? {}) } };
  const row = next[mod]!;
  if (value === 'none') delete row[act];
  else row[act] = value;
  if (act === 'view') {
    if (value === 'none') {
      for (const a of ALL_ACTIONS) delete row[a];
    } else {
      for (const a of ALL_ACTIONS) {
        const s = row[a];
        if (a !== 'view' && s && SCOPE_RANK[s] > SCOPE_RANK[value]) row[a] = value;
      }
    }
  } else if (value !== 'none') {
    const view = row.view;
    if (!view || SCOPE_RANK[view] < SCOPE_RANK[value]) row.view = value;
  }
  if (Object.keys(row).length === 0) delete next[mod];
  return next;
}
