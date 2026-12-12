import { describe, expect, it } from 'vitest';
import { applyMove, defaultDueBack, dueLabel, isOverdue, validateMove, type KeyState } from '@/modules/keys/service';

const now = new Date('2026-12-12T10:00:00+05:30');
const inOffice: KeyState = { status: 'in_office', holderType: 'office', holderUserId: null, holderContactId: null, dueBackAt: null };
const out: KeyState = { status: 'checked_out', holderType: 'agent', holderUserId: 'u1', holderContactId: null, dueBackAt: new Date(now.getTime() + 3_600_000) };

describe('key register rules', () => {
  it('check out to an agent defaults to 4 hours', () => {
    expect(validateMove(inOffice, { action: 'check_out', toHolderType: 'agent', toUserId: 'u1' }, now)).toBeNull();
    const s = applyMove({ action: 'check_out', toHolderType: 'agent', toUserId: 'u1' }, now);
    expect(s).toMatchObject({ status: 'checked_out', holderType: 'agent', holderUserId: 'u1', holderContactId: null });
    expect(s.dueBackAt!.getTime() - now.getTime()).toBe(4 * 3_600_000);
  });

  it('needs a holder and a future due time', () => {
    expect(validateMove(inOffice, { action: 'check_out', toHolderType: 'agent' }, now)).toMatch(/agent/);
    expect(validateMove(inOffice, { action: 'check_out', toHolderType: 'vendor' }, now)).toMatch(/vendor/);
    expect(validateMove(inOffice, { action: 'check_out', toHolderType: 'agent', toUserId: 'u1', dueBackAt: new Date(now.getTime() - 1) }, now)).toMatch(/future/);
  });

  it('cannot check out a key that is already out, or check in one that is in', () => {
    expect(validateMove(out, { action: 'check_out', toHolderType: 'agent', toUserId: 'u2' }, now)).toMatch(/already out/);
    expect(validateMove(inOffice, { action: 'check_in' }, now)).toMatch(/already in/);
    expect(validateMove(out, { action: 'check_in' }, now)).toBeNull();
  });

  it('handover to a tenant keeps the key with them, nothing due back', () => {
    const s = applyMove({ action: 'handover', toHolderType: 'tenant', toContactId: 'c1' }, now);
    expect(s).toEqual({ status: 'with_tenant', holderType: 'tenant', holderUserId: null, holderContactId: 'c1', dueBackAt: null });
    expect(defaultDueBack('owner', now)).toBeNull();
    expect(defaultDueBack('vendor', now)!.getTime() - now.getTime()).toBe(24 * 3_600_000);
  });

  it('lost keys can only be checked in', () => {
    const lost: KeyState = { ...inOffice, status: 'lost' };
    expect(validateMove(lost, { action: 'check_out', toHolderType: 'agent', toUserId: 'u1' }, now)).toMatch(/lost/);
    expect(validateMove(lost, { action: 'check_in' }, now)).toBeNull();
  });

  it('overdue and labels', () => {
    expect(isOverdue({ status: 'checked_out', dueBackAt: new Date(now.getTime() - 60_000) }, now)).toBe(true);
    expect(isOverdue({ status: 'with_tenant', dueBackAt: new Date(now.getTime() - 60_000) }, now)).toBe(false);
    expect(dueLabel(new Date(now.getTime() - 130 * 60_000), now)).toBe('2 h 10 min late');
    expect(dueLabel(new Date(now.getTime() + 45 * 60_000), now)).toBe('45 min left');
    expect(dueLabel(new Date(now.getTime() - 50 * 3_600_000), now)).toBe('2 days late');
  });
});
