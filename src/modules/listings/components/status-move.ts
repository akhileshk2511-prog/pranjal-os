'use client';
// Status moves shared by the board and the detail panel. Kept out of listings-board.tsx so the list page can load
// the board (dnd-kit, Motion) only when the board view is opened.
import { toast } from 'sonner';
import { changeListingStatus } from '../actions';
import { canTransition, isRental, STATUS_LABEL, statusFitsType, type ListingStatus } from '../constants';
import type { ListingRow } from '../types';

const UNDO_MS = 6000;

export interface StatusMove {
  id: string;
  from: ListingStatus;
  to: ListingStatus;
  wasPublished: boolean;
}

/** Why a move is not allowed, or null when it is. Mirrors the server rules for instant feedback. */
export function moveBlocker(row: ListingRow, to: ListingStatus): string | null {
  if (row.status === to) return null;
  if (!row.canEdit) return 'You can only move your own listings';
  if (!canTransition(row.status, to)) return `${STATUS_LABEL[row.status]} listings cannot move to ${STATUS_LABEL[to]}`;
  if (!statusFitsType(to, row.listingType)) return isRental(row.listingType) ? 'Rentals close as Rented, not Sold' : 'Sale listings close as Sold, not Rented';
  return null;
}

/**
 * Runs a status change with optimistic update and an Undo toast.
 * `apply` patches local rows; it is called again with the reverse move on failure or undo.
 */
export async function runStatusMove(row: ListingRow, to: ListingStatus, apply: (id: string, status: ListingStatus, published?: boolean) => void) {
  const blocker = moveBlocker(row, to);
  if (blocker) {
    toast.error(blocker);
    return;
  }
  if (row.status === to) return;
  const from = row.status;
  const unpublishes = row.isPublished && ['draft', 'off_market', 'expired'].includes(to);
  apply(row.id, to, unpublishes ? false : row.isPublished);
  const res = await changeListingStatus({ id: row.id, status: to });
  if (!res.ok) {
    apply(row.id, from, row.isPublished);
    toast.error(res.error);
    return;
  }
  toast(`${row.code} moved to ${STATUS_LABEL[to]}${res.data.unpublished ? ', removed from website' : ''}`, {
    duration: UNDO_MS,
    action: {
      label: 'Undo',
      onClick: async () => {
        apply(row.id, from, row.isPublished);
        const undo = await changeListingStatus({ id: row.id, status: from, undo: { from: to, republish: res.data.unpublished } });
        if (!undo.ok) {
          apply(row.id, to, unpublishes ? false : row.isPublished);
          toast.error(undo.error);
        } else toast.success(`${row.code} back to ${STATUS_LABEL[from]}`);
      },
    },
  });
}

