'use server';
// Expenses (F10.8): what a deal, listing or campaign cost, for profit per deal and campaign ROI.
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { expenses } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { formatINR } from '@/lib/format';

import { EXPENSE_CATEGORIES } from './categories';

export const createExpense = action(
  {
    module: 'expenses',
    perm: 'create',
    input: z.object({
      category: z.enum(EXPENSE_CATEGORIES),
      vendor: z.string().trim().max(120).nullable().default(null),
      amountPaise: z.number().int().min(100).max(100_000_000_00),
      gstPaise: z.number().int().min(0).default(0),
      incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dealId: z.uuid().nullable().default(null),
      listingId: z.uuid().nullable().default(null),
      campaignId: z.uuid().nullable().default(null),
      note: z.string().trim().max(500).nullable().default(null),
    }),
    audit: { action: 'create', entityType: 'expenses' },
  },
  async ({ tx, session, input, setAudit }) => {
    const [e] = await tx.insert(expenses).values({ ...input, organisationId: session.orgId, createdBy: session.userId }).returning({ id: expenses.id });
    setAudit({ summary: `${formatINR(input.amountPaise)} ${input.category}${input.vendor ? ` to ${input.vendor}` : ''}` });
    return e!;
  },
);

export const deleteExpense = action(
  { module: 'expenses', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'expenses' } },
  async ({ tx, session, input }) => {
    const [e] = await tx.update(expenses).set({ deletedAt: new Date(), updatedBy: session.userId }).where(and(eq(expenses.id, input.id), isNull(expenses.deletedAt))).returning({ id: expenses.id });
    if (!e) throw new ActionError('Expense not found');
    return e;
  },
);
