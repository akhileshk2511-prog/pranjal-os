import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { leads } from '@/db/schema';
import type { RoleKey, Session } from '@/lib/auth/types';
import { applyFieldMask, can, DEFAULT_PERMISSIONS, maskPhone, scopeFor, scopeWhere } from '@/lib/rbac';

function session(roleKey: RoleKey, extra: Partial<Session> = {}): Session {
  return {
    sessionId: 's', userId: '00000000-0000-7000-8000-000000000001', orgId: 'o', orgName: 'Pranjal Properties',
    roleKey, roleName: roleKey, fullName: 'Test', email: 't@example.com', avatarUrl: null, branchId: null,
    teamIds: [], isSuperAdmin: roleKey === 'super_admin', locale: 'en', permissions: DEFAULT_PERMISSIONS[roleKey], ...extra,
  };
}

describe('permission matrix', () => {
  it('directors can do everything in all scope', () => {
    expect(scopeFor(session('director'), 'leads', 'delete')).toBe('all');
    expect(can(session('director'), 'settings', 'edit')).toBe(true);
  });
  it('agents are scoped to their own leads but see all listings', () => {
    expect(scopeFor(session('agent'), 'leads', 'view')).toBe('own');
    expect(scopeFor(session('agent'), 'listings', 'view')).toBe('all');
    expect(can(session('agent'), 'leads', 'export')).toBe(false);
  });
  it('callers cannot export anything', () => {
    const s = session('caller');
    for (const mod of Object.keys(s.permissions) as (keyof typeof s.permissions)[]) {
      expect(can(s, mod, 'export')).toBe(false);
    }
  });
  it('content editors have no CRM access', () => {
    const s = session('content_editor');
    for (const m of ['leads', 'contacts', 'owners', 'calls', 'deals', 'inbox'] as const) expect(can(s, m, 'view')).toBe(false);
    expect(can(s, 'cms', 'create')).toBe(true);
    expect(can(s, 'media', 'delete')).toBe(true);
  });
  it('sales managers work at team scope', () => {
    expect(scopeFor(session('sales_manager'), 'leads', 'assign')).toBe('team');
  });
  it('front desk can create walk-ins and leads for the branch', () => {
    expect(scopeFor(session('front_desk'), 'walk_ins', 'create')).toBe('branch');
    expect(can(session('front_desk'), 'leads', 'create')).toBe(true);
    expect(can(session('front_desk'), 'leads', 'delete')).toBe(false);
  });
  it('accounts own finance modules', () => {
    expect(scopeFor(session('accounts'), 'commissions', 'approve')).toBe('all');
    expect(can(session('accounts'), 'leads', 'view')).toBe(false);
  });
  it('super admin bypasses the matrix', () => {
    expect(scopeFor(session('super_admin', { permissions: {} }), 'ai', 'delete')).toBe('all');
  });
});

describe('field masking', () => {
  it('masks phone numbers keeping first and last 3 digits', () => {
    expect(maskPhone('+91 90000 01234')).toBe('+91 9XXXX XX234');
    expect(maskPhone('+919876543210')).toBe('+91 9XXXX XX210');
    expect(maskPhone(null)).toBeNull();
  });
  it('masks contact phone and email for callers only', () => {
    const row = { id: '1', fullName: 'Demo Buyer', primaryPhone: '+919000012345', primaryEmail: 'buyer@example.com', altPhones: ['+919000012346'] };
    const masked = applyFieldMask(session('caller'), 'contacts', row);
    expect(masked.primaryPhone).toBe('+91 9XXXX XX345');
    expect(masked.primaryEmail).toBe('b****@example.com');
    expect('altPhones' in masked).toBe(false);
    expect(masked.fullName).toBe('Demo Buyer');
    expect(applyFieldMask(session('agent'), 'contacts', row)).toEqual(row);
  });
});

describe('scopeWhere', () => {
  const dialect = new PgDialect({ casing: 'snake_case' });
  const render = (s: Session, action: 'view' | 'delete' = 'view') => {
    const cond = scopeWhere(s, 'leads', action, leads.ownerUserId);
    return cond ? dialect.sqlToQuery(cond).sql : undefined;
  };
  it('adds no filter for all scope', () => expect(render(session('director'))).toBeUndefined());
  it('filters to owner for own scope', () => expect(render(session('agent'))).toBe('"leads"."owner_user_id" = $1'));
  it('expands team scope to team members', () => {
    const sql = render(session('sales_manager', { teamIds: ['00000000-0000-7000-8000-0000000000aa'] }));
    expect(sql).toContain('team_members');
  });
  it('denies when no permission', () => expect(render(session('content_editor'))).toBe('false'));
});
