'use server';
// Accept or dismiss a data-quality suggestion. Accepting a phone fix rewrites the number in its normal form.
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { aiOutputs, contacts } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { normalizePhone } from '@/lib/auth/crypto';


// Rules, not a model, find these; the row still records who decided what (ai_outputs is the suggestions ledger).
async function remember(tx: Tx, orgId: string, userId: string, key: string, status: 'accepted' | 'rejected', contactId: string | null): Promise<string> {
  const [row] = await tx
    .insert(aiOutputs)
    .values({
      organisationId: orgId, createdBy: userId, kind: 'data_quality', subjectType: contactId ? 'contact' : null, subjectId: contactId, provider: 'mock', model: 'rules',
      inputRefs: [], output: { key, _meta: { promptVersion: 'data-quality-v1' } }, status, tokensIn: 0, tokensOut: 0, latencyMs: 0,
    })
    .returning({ id: aiOutputs.id });
  return row!.id;
}

export const dismissIssue = action(
  { module: 'contacts', perm: 'view', input: z.object({ key: z.string().min(3).max(400) }) },
  async ({ tx, session, input }) => {
    const id = await remember(tx, session.orgId, session.userId, input.key, 'rejected', null);
    return { id };
  },
);

export const fixPhone = action(
  { module: 'contacts', perm: 'edit', input: z.object({ contactId: z.uuid() }), audit: { action: 'update', entityType: 'contacts' }, tags: ['contacts'] },
  async ({ tx, session, input, setAudit }) => {
    const [c] = await tx.select({ id: contacts.id, phone: contacts.primaryPhone }).from(contacts).where(and(eq(contacts.id, input.contactId), isNull(contacts.deletedAt))).limit(1);
    if (!c?.phone) throw new ActionError('Contact not found');
    const fixed = normalizePhone(c.phone);
    if (!fixed) throw new ActionError('This number cannot be fixed automatically');
    await tx.update(contacts).set({ primaryPhone: fixed, phoneNormalized: fixed.slice(3), updatedBy: session.userId }).where(eq(contacts.id, c.id));
    await remember(tx, session.orgId, session.userId, `phone:${c.id}`, 'accepted', c.id);
    setAudit({ entityId: c.id, summary: 'Tidied a phone number from the data-quality list' });
    return { id: c.id };
  },
);
