// Budget approval rules (F11.7). Managers approve up to ₹1 lakh; above that only a director. Nobody approves their own.
import type { RoleKey } from '@/lib/auth/types';

export const MANAGER_LIMIT_PAISE = 1_00_000_00;

export function approverFor(amountPaise: number): 'manager' | 'director' {
  return amountPaise > MANAGER_LIMIT_PAISE ? 'director' : 'manager';
}

export function canDecide(role: RoleKey, isRequester: boolean, amountPaise: number): { ok: true } | { ok: false; reason: string } {
  if (isRequester) return { ok: false, reason: 'You cannot approve your own budget request' };
  if (role === 'director' || role === 'super_admin') return { ok: true };
  if (role === 'sales_manager') return approverFor(amountPaise) === 'manager' ? { ok: true } : { ok: false, reason: 'Budgets above ₹1,00,000 need a director' };
  return { ok: false, reason: 'Only a manager or director can approve budgets' };
}
