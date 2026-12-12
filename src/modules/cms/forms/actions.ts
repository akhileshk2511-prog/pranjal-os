'use server';
import { updateTag } from 'next/cache';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { forms } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { can } from '@/lib/rbac';
import { requireSession } from '@/lib/auth';
import { withOrg } from '@/db/client';
import { formTag } from './public';
import { recentSubmissions, type SubmissionRow } from './queries';
import { saveFormInput } from './schema';

export const saveForm = action(
  { module: 'cms', perm: 'edit', input: saveFormInput, audit: { action: 'update', entityType: 'forms' } },
  async ({ tx, session, input }) => {
    const [clash] = await tx
      .select({ id: forms.id })
      .from(forms)
      .where(and(eq(forms.key, input.key), isNull(forms.deletedAt), input.id ? ne(forms.id, input.id) : undefined))
      .limit(1);
    if (clash) throw new ActionError('Another form uses this key', { key: ['Pick another key'] });
    let oldKey: string | null = null;
    let consentVersion = 'v1';
    if (input.id) {
      const [cur] = await tx.select({ key: forms.key, consentText: forms.consentText, consentVersion: forms.consentVersion }).from(forms).where(and(eq(forms.id, input.id), isNull(forms.deletedAt))).limit(1);
      if (!cur) throw new ActionError('This form was deleted');
      oldKey = cur.key;
      // A new consent wording is a new notice version (DPDP evidence keeps the text each person agreed to).
      consentVersion = cur.consentText === input.consentText ? cur.consentVersion : `v${(Number(cur.consentVersion.replace(/\D/g, '')) || 1) + 1}`;
    }
    const values = {
      key: input.key,
      name: input.name,
      fields: input.fields,
      consentText: input.consentText,
      consentVersion,
      successMessage: input.successMessage || null,
      routing: input.sourceKey ? { sourceKey: input.sourceKey } : {},
      isActive: input.isActive,
      updatedBy: session.userId,
      updatedAt: new Date(),
    };
    const [row] = input.id
      ? await tx.update(forms).set(values).where(eq(forms.id, input.id)).returning({ id: forms.id })
      : await tx.insert(forms).values({ ...values, organisationId: session.orgId, createdBy: session.userId }).returning({ id: forms.id });
    updateTag(formTag(input.key));
    if (oldKey && oldKey !== input.key) updateTag(formTag(oldKey));
    updateTag('cms:forms');
    return { id: row!.id, consentVersion };
  },
);

export const deleteForm = action(
  { module: 'cms', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'forms' } },
  async ({ tx, session, input }) => {
    const [f] = await tx.update(forms).set({ deletedAt: new Date(), isActive: false, updatedBy: session.userId }).where(eq(forms.id, input.id)).returning({ key: forms.key });
    if (f) updateTag(formTag(f.key));
    updateTag('cms:forms');
    return { id: input.id };
  },
);

/** Submissions contain personal data, so they need the leads permission, not just cms. */
export async function loadSubmissions(formId: string): Promise<{ ok: true; rows: SubmissionRow[] } | { ok: false; error: string }> {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return { ok: false, error: 'Submissions include contact details. Ask a manager to see them.' };
  if (!z.uuid().safeParse(formId).success) return { ok: false, error: 'Bad form id' };
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => recentSubmissions(tx, formId));
  return { ok: true, rows };
}
