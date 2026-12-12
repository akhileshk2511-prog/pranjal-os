// Command palette actions and the shortcut catalogue (design-system.md 6.5 and 6.6).
// Actions route to placeholder pages until each module ships; `href` is replaced by real handlers later.
import type { AppModule, PermAction } from '@/lib/auth/types';

export interface PaletteAction {
  id: string;
  label: string;
  keywords?: string[];
  /** Shortcut hint shown in the palette, e.g. ['C', 'L'] */
  keys?: string[];
  href: string;
  /** Hidden unless the session can do this. */
  perm?: { module: AppModule; action: PermAction };
}

export const PALETTE_ACTIONS: PaletteAction[] = [
  { id: 'new-lead', label: 'New lead', keywords: ['add', 'create', 'enquiry'], keys: ['C', 'L'], href: '/app/leads?new=1', perm: { module: 'leads', action: 'create' } },
  { id: 'new-listing', label: 'New listing', keywords: ['add', 'property', 'stock'], keys: ['C', 'S'], href: '/app/listings?new=1', perm: { module: 'listings', action: 'create' } },
  { id: 'new-task', label: 'New task', keywords: ['callback', 'reminder'], keys: ['C', 'T'], href: '/app/tasks?new=1', perm: { module: 'tasks', action: 'create' } },
  { id: 'book-visit', label: 'Book visit', keywords: ['site visit', 'showing'], keys: ['C', 'V'], href: '/app/visits?new=1', perm: { module: 'visits', action: 'create' } },
  { id: 'log-call', label: 'Log call', keywords: ['phone', 'outcome'], href: '/app/calling?log=1', perm: { module: 'calls', action: 'create' } },
  { id: 'start-calling', label: 'Start calling', keywords: ['dialer', 'queue'], href: '/app/calling', perm: { module: 'calls', action: 'view' } },
  { id: 'share-listing', label: 'Share listing', keywords: ['whatsapp', 'send'], href: '/app/listings?share=1', perm: { module: 'listings', action: 'view' } },
  { id: 'new-inspection', label: 'New inspection', keywords: ['move-in', 'move-out', 'condition report'], href: '/app/inspections?new=1', perm: { module: 'leases', action: 'create' } },
  { id: 'new-automation', label: 'New automation', keywords: ['workflow', 'drip', 'follow-up'], href: '/app/automations', perm: { module: 'automation', action: 'create' } },
  { id: 'new-segment', label: 'New segment', keywords: ['smart list', 'audience'], href: '/app/segments/new', perm: { module: 'segments', action: 'create' } },
  { id: 'add-walk-in', label: 'Add walk-in', keywords: ['visitor', 'front desk'], href: '/app/walk-ins?new=1', perm: { module: 'walk_ins', action: 'create' } },
  { id: 'ask', label: 'Ask in plain words', keywords: ['ai', 'search', 'find', 'report', 'how many'], href: '/app/ask', perm: { module: 'leads', action: 'view' } },
  { id: 'data-quality', label: 'Data quality', keywords: ['duplicates', 'missing', 'clean up', 'fix'], href: '/app/data-quality', perm: { module: 'leads', action: 'view' } },
  { id: 'shortcuts', label: 'Keyboard shortcuts', keywords: ['help', 'keys'], keys: ['?'], href: '/app/help/shortcuts' },
];

/** C then key creates a record. */
export const CREATE_KEYS: Record<string, string> = { l: 'new-lead', s: 'new-listing', t: 'new-task', v: 'book-visit' };

export interface ShortcutRow {
  scope: string;
  keys: string[];
  action: string;
}

export const SHORTCUTS: ShortcutRow[] = [
  { scope: 'Global', keys: ['Ctrl/Cmd', 'K'], action: 'Command palette' },
  { scope: 'Global', keys: ['/'], action: 'Focus search in current list' },
  { scope: 'Global', keys: ['?'], action: 'Show keyboard shortcuts' },
  { scope: 'Global', keys: ['G', 'D'], action: 'Go to My day' },
  { scope: 'Global', keys: ['G', 'I'], action: 'Go to Inbox' },
  { scope: 'Global', keys: ['G', 'L'], action: 'Go to Leads' },
  { scope: 'Global', keys: ['G', 'P'], action: 'Go to Pipeline' },
  { scope: 'Global', keys: ['G', 'C'], action: 'Go to Calling floor' },
  { scope: 'Global', keys: ['G', 'V'], action: 'Go to Visits' },
  { scope: 'Global', keys: ['G', 'S'], action: 'Go to Listings' },
  { scope: 'Global', keys: ['G', 'O'], action: 'Go to Owners' },
  { scope: 'Global', keys: ['G', 'T'], action: 'Go to Tasks' },
  { scope: 'Global', keys: ['G', 'R'], action: 'Go to Reports' },
  { scope: 'Global', keys: ['C', 'L'], action: 'Create lead' },
  { scope: 'Global', keys: ['C', 'S'], action: 'Create listing' },
  { scope: 'Global', keys: ['C', 'T'], action: 'Create task' },
  { scope: 'Global', keys: ['C', 'V'], action: 'Book visit' },
  { scope: 'Global', keys: ['Ctrl/Cmd', 'B'], action: 'Toggle sidebar' },
  { scope: 'Global', keys: ['Alt', 'T'], action: 'Focus notifications toasts' },
  { scope: 'List', keys: ['J'], action: 'Next row' },
  { scope: 'List', keys: ['K'], action: 'Previous row' },
  { scope: 'List', keys: ['Enter'], action: 'Open detail panel' },
  { scope: 'List', keys: ['Esc'], action: 'Close panel or clear selection' },
  { scope: 'List', keys: ['X'], action: 'Select row' },
  { scope: 'Record', keys: ['E'], action: 'Edit field inline' },
  { scope: 'Record', keys: ['C'], action: 'Call' },
  { scope: 'Record', keys: ['W'], action: 'WhatsApp' },
  { scope: 'Record', keys: ['V'], action: 'Book visit' },
  { scope: 'Record', keys: ['T'], action: 'Add task' },
  { scope: 'Record', keys: ['N'], action: 'Add note' },
  { scope: 'Inbox', keys: ['J'], action: 'Next conversation' },
  { scope: 'Inbox', keys: ['K'], action: 'Previous conversation' },
  { scope: 'Inbox', keys: ['R'], action: 'Reply' },
  { scope: 'Inbox', keys: ['A'], action: 'Assign' },
  { scope: 'Inbox', keys: ['E'], action: 'Close conversation' },
  { scope: 'Inbox', keys: ['/'], action: 'Canned replies (in the composer)' },
  { scope: 'Forms', keys: ['Ctrl/Cmd', 'Enter'], action: 'Save and close' },
];
