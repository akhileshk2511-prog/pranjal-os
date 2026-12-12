import type { UnitStatus } from '../service';

/** Cell colours per status. Text labels always accompany colour (status is never colour only). */
export const STATUS_CELL: Record<UnitStatus, string> = {
  available: 'border-success/40 bg-success/10 text-success-text hover:bg-success/20',
  hold: 'border-warning/50 bg-warning/15 text-warning-text hover:bg-warning/25',
  booked: 'border-info/40 bg-info/15 text-info-text hover:bg-info/25',
  sold: 'border-neutral-300 bg-neutral-200 text-neutral-700 hover:bg-neutral-300 dark:bg-surface-raised dark:text-fg-muted',
  blocked: 'border-danger/40 bg-danger/10 text-danger-text hover:bg-danger/20',
  not_released: 'border-dashed border-neutral-300 bg-surface text-fg-subtle hover:bg-neutral-50',
};

export const STATUS_DOT: Record<UnitStatus, string> = {
  available: 'bg-success',
  hold: 'bg-warning',
  booked: 'bg-info',
  sold: 'bg-neutral-500',
  blocked: 'bg-danger',
  not_released: 'border border-dashed border-neutral-400 bg-surface',
};
