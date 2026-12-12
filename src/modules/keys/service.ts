// Pure key register rules: what each movement does to a key, validation, due-back defaults and overdue checks.

export type KeyStatus = 'in_office' | 'checked_out' | 'with_owner' | 'with_tenant' | 'lost';
export type KeyAction = 'check_out' | 'check_in' | 'handover' | 'returned_to_owner' | 'lost';
export type HolderType = 'office' | 'agent' | 'owner' | 'tenant' | 'vendor' | 'other';

export const STATUS_LABEL: Record<KeyStatus, string> = {
  in_office: 'In office',
  checked_out: 'Checked out',
  with_owner: 'With owner',
  with_tenant: 'With tenant',
  lost: 'Lost',
};

export const ACTION_LABEL: Record<KeyAction, string> = {
  check_out: 'Checked out',
  check_in: 'Checked in',
  handover: 'Handed over',
  returned_to_owner: 'Returned to owner',
  lost: 'Marked lost',
};

export const HOLDER_LABEL: Record<HolderType, string> = {
  office: 'Office',
  agent: 'Agent',
  owner: 'Owner',
  tenant: 'Tenant',
  vendor: 'Vendor',
  other: 'Other',
};

export interface MoveInput {
  action: KeyAction;
  toHolderType?: HolderType | null;
  toUserId?: string | null;
  toContactId?: string | null;
  dueBackAt?: Date | null;
}

export interface KeyState {
  status: KeyStatus;
  holderType: HolderType;
  holderUserId: string | null;
  holderContactId: string | null;
  dueBackAt: Date | null;
}

const HOUR = 3_600_000;

/** Default due-back time: agents bring keys back the same afternoon, vendors and others within a day. */
export function defaultDueBack(holder: HolderType, now: Date): Date | null {
  if (holder === 'agent') return new Date(now.getTime() + 4 * HOUR);
  if (holder === 'vendor' || holder === 'other') return new Date(now.getTime() + 24 * HOUR);
  return null; // owner and tenant keep keys; nothing is due back
}

/** Returns an error message, or null when the move is allowed. */
export function validateMove(current: KeyState, m: MoveInput, now: Date): string | null {
  if (current.status === 'lost' && m.action !== 'check_in') return 'This key is marked lost. Check it in if it was found.';
  switch (m.action) {
    case 'check_out':
    case 'handover': {
      if (current.status === 'checked_out') return 'This key is already out. Check it in first.';
      const h = m.toHolderType ?? (m.action === 'check_out' ? 'agent' : null);
      if (!h || h === 'office') return 'Pick who is taking the key';
      if (h === 'agent' && !m.toUserId) return 'Pick the agent taking the key';
      if (h !== 'agent' && !m.toContactId) return `Pick the ${HOLDER_LABEL[h].toLowerCase()} taking the key`;
      if (m.dueBackAt && m.dueBackAt.getTime() <= now.getTime()) return 'Due back time must be in the future';
      return null;
    }
    case 'check_in':
      return current.status === 'in_office' ? 'This key is already in the office' : null;
    case 'returned_to_owner':
      return current.status === 'with_owner' ? 'This key is already with the owner' : null;
    case 'lost':
      return null;
  }
}

/** The key's state after a valid move. */
export function applyMove(m: MoveInput, now: Date): KeyState {
  switch (m.action) {
    case 'check_in':
      return { status: 'in_office', holderType: 'office', holderUserId: null, holderContactId: null, dueBackAt: null };
    case 'returned_to_owner':
      return { status: 'with_owner', holderType: 'owner', holderUserId: null, holderContactId: m.toContactId ?? null, dueBackAt: null };
    case 'lost':
      return { status: 'lost', holderType: 'other', holderUserId: null, holderContactId: null, dueBackAt: null };
    case 'check_out':
    case 'handover': {
      const h = m.toHolderType ?? 'agent';
      const status: KeyStatus = h === 'owner' ? 'with_owner' : h === 'tenant' ? 'with_tenant' : 'checked_out';
      const due = status === 'checked_out' ? (m.dueBackAt ?? defaultDueBack(h, now)) : null;
      return {
        status,
        holderType: h,
        holderUserId: h === 'agent' ? (m.toUserId ?? null) : null,
        holderContactId: h === 'agent' ? null : (m.toContactId ?? null),
        dueBackAt: due,
      };
    }
  }
}

export function isOverdue(k: { status: KeyStatus; dueBackAt: Date | string | null }, now: Date): boolean {
  return k.status === 'checked_out' && !!k.dueBackAt && new Date(k.dueBackAt).getTime() < now.getTime();
}

/** "2 h 10 min late", "45 min left". */
export function dueLabel(due: Date | string, now: Date): string {
  const ms = new Date(due).getTime() - now.getTime();
  const mins = Math.round(Math.abs(ms) / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const d = Math.floor(h / 24);
  const span = d >= 1 ? `${d} ${d === 1 ? 'day' : 'days'}` : h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
  return ms < 0 ? `${span} late` : `${span} left`;
}
