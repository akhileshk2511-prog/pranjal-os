'use server';
// Settings > Call outcomes: create, edit, reorder and switch off dispositions.
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { dispositions } from '@/db/schema';
import { action, ActionError } from '@/lib/action';

const CATEGORIES = ['connected_positive', 'connected_neutral', 'connected_negative', 'callback', 'not_connected', 'wrong_number', 'dnd'] as const;

const input = z.object({
  id: z.uuid().optional(),
  label: z.string().trim().min(2, 'Name the outcome').max(60),
  category: z.enum(CATEGORIES),
  hotkey: z.string().regex(/^[1-9]$/, 'Use a single digit 1 to 9').nullable().optional(),
  requiresFollowUp: z.boolean().default(false),
  endsQueueItem: z.boolean().default(true),
  retryAfterMinutes: z.number().int().min(5).max(43_200).nullable().optional(),
  position: z.number().int().min(0).max(1000).optional(),
  isActive: z.boolean().default(true),
});

function keyOf(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'outcome';
}

export const saveDisposition = action(
  { module: 'calls', perm: 'edit', input, audit: { action: 'update', entityType: 'dispositions' } },
  async ({ tx, session, input: i }) => {
    if (session.roleKey === 'caller' || session.roleKey === 'agent') throw new ActionError('Only managers can change call outcomes');
    if (i.hotkey) {
      const [clash] = await tx
        .select({ label: dispositions.label })
        .from(dispositions)
        .where(and(eq(dispositions.hotkey, i.hotkey), eq(dispositions.isActive, true), isNull(dispositions.deletedAt), i.id ? ne(dispositions.id, i.id) : undefined))
        .limit(1);
      if (clash) throw new ActionError(`Key ${i.hotkey} is already used by ${clash.label}`, { hotkey: ['Already in use'] });
    }
    const values = {
      label: i.label,
      category: i.category,
      hotkey: i.hotkey ?? null,
      requiresFollowUp: i.requiresFollowUp,
      endsQueueItem: i.endsQueueItem,
      retryAfterMinutes: i.retryAfterMinutes ?? null,
      isActive: i.isActive,
      ...(i.position !== undefined ? { position: i.position } : {}),
    };
    if (i.id) {
      const [row] = await tx.update(dispositions).set(values).where(eq(dispositions.id, i.id)).returning({ id: dispositions.id });
      if (!row) throw new ActionError('Outcome not found');
      return row;
    }
    let key = keyOf(i.label);
    const [taken] = await tx.select({ id: dispositions.id }).from(dispositions).where(eq(dispositions.key, key)).limit(1);
    if (taken) key = `${key}_${Date.now().toString(36).slice(-4)}`;
    const [row] = await tx.insert(dispositions).values({ organisationId: session.orgId, key, position: i.position ?? 100, ...values }).returning({ id: dispositions.id });
    return row!;
  },
);
