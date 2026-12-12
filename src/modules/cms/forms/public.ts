// Public form definitions, cached per key. Expired by the forms admin actions (tag cms-form:{key}).
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { forms } from '@/db/schema';
import { siteOrgId } from '@/modules/site/org';
import type { FormField, PublicForm } from './schema';

export const formTag = (key: string) => `cms-form:${key}`;

export async function getPublicForm(key: string): Promise<PublicForm | null> {
  'use cache';
  cacheLife('days');
  cacheTag(formTag(key), 'cms:forms');
  const orgId = await siteOrgId();
  const [f] = await withOrg({ orgId }, (tx) =>
    tx
      .select({ key: forms.key, name: forms.name, fields: forms.fields, consentText: forms.consentText, successMessage: forms.successMessage })
      .from(forms)
      .where(and(eq(forms.key, key), eq(forms.isActive, true), isNull(forms.deletedAt)))
      .limit(1),
  );
  if (!f) return null;
  return { key: f.key, name: f.name, fields: f.fields as FormField[], consentText: f.consentText, successMessage: f.successMessage };
}
