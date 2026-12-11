import { describe, expect, it } from 'vitest';
import type { PermissionMap, RoleKey, Session } from '@/lib/auth/types';
import { applyFieldMask, DEFAULT_PERMISSIONS, fieldAccess } from '@/lib/rbac';
import { ALL_MODULES } from '@/lib/rbac/matrix';
import { csvCell, toCsv } from '@/modules/admin/audit-csv';
import {
  diffFieldRules,
  diffPermissions,
  fieldRulesSchema,
  MODULE_GROUPS,
  permissionMatrixSchema,
  roleKeyFromName,
  saveRoleSchema,
  setCell,
} from '@/modules/admin/roles-matrix';

function session(roleKey: RoleKey, extra: Partial<Session> = {}): Session {
  return {
    sessionId: 's', userId: 'u', orgId: 'o', orgName: 'Org', roleKey, roleName: roleKey, fullName: 'T', email: 't@example.com',
    avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[roleKey], ...extra,
  };
}

describe('module groups', () => {
  it('list every module exactly once', () => {
    const listed = MODULE_GROUPS.flatMap((g) => g.modules);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...ALL_MODULES].sort());
  });
});

describe('matrix save validation', () => {
  it('accepts every default role matrix', () => {
    for (const k of Object.keys(DEFAULT_PERMISSIONS) as RoleKey[]) {
      expect(permissionMatrixSchema.safeParse(DEFAULT_PERMISSIONS[k]).success, k).toBe(true);
    }
  });
  it('rejects an action without view', () => {
    const r = permissionMatrixSchema.safeParse({ leads: { export: 'own' } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/needs view/);
  });
  it('rejects an action wider than view', () => {
    const r = permissionMatrixSchema.safeParse({ leads: { view: 'own', edit: 'all' } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/wider than view/);
  });
  it('rejects unknown modules, actions and scopes', () => {
    expect(permissionMatrixSchema.safeParse({ spaceships: { view: 'all' } }).success).toBe(false);
    expect(permissionMatrixSchema.safeParse({ leads: { view: 'all', fly: 'all' } }).success).toBe(false);
    expect(permissionMatrixSchema.safeParse({ leads: { view: 'galaxy' } }).success).toBe(false);
  });
  it('rejects duplicate field rules', () => {
    const r = fieldRulesSchema.safeParse([
      { entity: 'contacts', field: 'primaryPhone', access: 'masked' },
      { entity: 'contacts', field: 'primaryPhone', access: 'hidden' },
    ]);
    expect(r.success).toBe(false);
  });
  it('validates the whole save payload', () => {
    const ok = saveRoleSchema.safeParse({
      roleId: '0190a7a2-0000-7000-8000-000000000001',
      name: 'Agent',
      permissions: DEFAULT_PERMISSIONS.agent,
      fieldRules: [],
    });
    expect(ok.success).toBe(true);
    expect(saveRoleSchema.safeParse({ roleId: 'x', name: 'A', permissions: {}, fieldRules: [] }).success).toBe(false);
  });
});

describe('setCell keeps the matrix valid', () => {
  it('raises view when granting a wider action', () => {
    const m = setCell({}, 'leads', 'export', 'team');
    expect(m.leads).toEqual({ export: 'team', view: 'team' });
    expect(permissionMatrixSchema.safeParse(m).success).toBe(true);
  });
  it('lowers wider actions when view is narrowed, and clears the row when view is removed', () => {
    let m: PermissionMap = { leads: { view: 'all', edit: 'all', create: 'own' } };
    m = setCell(m, 'leads', 'view', 'team');
    expect(m.leads).toEqual({ view: 'team', edit: 'team', create: 'own' });
    m = setCell(m, 'leads', 'view', 'none');
    expect(m.leads).toBeUndefined();
  });
  it('removing an action leaves view alone', () => {
    const m = setCell({ leads: { view: 'own', export: 'own' } }, 'leads', 'export', 'none');
    expect(m.leads).toEqual({ view: 'own' });
  });
});

describe('diffs for the audit trail', () => {
  it('reports permission changes as module.action from and to', () => {
    const d = diffPermissions({ leads: { view: 'own', export: 'own' } }, { leads: { view: 'team' } });
    expect(d).toEqual({ 'leads.view': { from: 'own', to: 'team' }, 'leads.export': { from: 'own', to: 'none' } });
  });
  it('reports field rule changes', () => {
    const d = diffFieldRules(
      [{ entity: 'contacts', field: 'primaryPhone', access: 'masked' }],
      [{ entity: 'contacts', field: 'primaryPhone', access: 'hidden' }, { entity: 'deals', field: 'valuePaise', access: 'read' }],
    );
    expect(d).toEqual({
      'field:contacts.primaryPhone': { from: 'masked', to: 'hidden' },
      'field:deals.valuePaise': { from: 'default', to: 'read' },
    });
  });
  it('custom role keys are safe and prefixed', () => {
    expect(roleKeyFromName('Senior Agent (Lokhandwala)')).toBe('custom_senior_agent_lokhandwala');
    expect(roleKeyFromName('!!!')).toBe('custom_role');
  });
});

describe('field rule application', () => {
  const row = { name: 'Asha', primaryPhone: '+919000001234', primaryEmail: 'asha@example.com', altPhones: ['+919000004321'] };

  it('uses rules loaded from the database when present', () => {
    const s = session('agent', { fieldRules: { contacts: { primaryPhone: 'masked', primaryEmail: 'hidden' } } });
    const out = applyFieldMask(s, 'contacts', row);
    expect(out.primaryPhone).toBe('+91 9XXXX XX234');
    expect('primaryEmail' in out).toBe(false);
    expect(out.altPhones).toEqual(row.altPhones);
    expect(fieldAccess(s, 'contacts', 'primaryEmail')).toBe('hidden');
  });
  it('an empty database rule set means no masking, even for callers', () => {
    const s = session('caller', { fieldRules: {} });
    expect(applyFieldMask(s, 'contacts', row)).toEqual(row);
  });
  it('falls back to role defaults when the session has no loaded rules', () => {
    const s = session('caller');
    expect(applyFieldMask(s, 'contacts', row).primaryPhone).toBe('+91 9XXXX XX234');
  });
  it('super admins always see everything', () => {
    const s = session('caller', { isSuperAdmin: true, fieldRules: { contacts: { primaryPhone: 'hidden' } } });
    expect(applyFieldMask(s, 'contacts', row)).toEqual(row);
  });
});

describe('audit CSV', () => {
  it('quotes cells and neutralises formulas', () => {
    expect(csvCell('a "b"')).toBe('"a ""b"""');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell(null)).toBe('');
  });
  it('writes a header and one line per row', () => {
    const csv = toCsv([
      {
        id: '1', createdAt: '2026-12-11T10:00:00.000Z', actorId: 'u', actorName: 'Meghna Gupta', actorType: 'user', action: 'permission_change',
        entityType: 'roles', entityId: 'r', summary: 'Updated Agent', changes: { 'leads.export': { from: 'own', to: 'none' } }, meta: null, ip: null, userAgent: null,
      },
    ]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('"Action"');
    expect(lines[1]).toContain('"permission_change"');
    expect(lines[1]).toContain('Meghna Gupta');
  });
});
