import 'server-only';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { forms, formSubmissions, leads } from '@/db/schema';
import type { FormField } from './schema';

export interface FormRow {
  id: string;
  key: string;
  name: string;
  fields: FormField[];
  consentText: string;
  successMessage: string | null;
  sourceKey: string;
  isActive: boolean;
  submissions: number;
  lastSubmissionAt: string | null;
  updatedAt: string;
}

export async function listForms(tx: Tx): Promise<FormRow[]> {
  const rows = await tx
    .select({
      f: forms,
      n: sql<number>`(select count(*)::int from form_submissions s where s.form_id = ${forms.id})`,
      last: sql<Date | null>`(select max(s.created_at) from form_submissions s where s.form_id = ${forms.id})`,
    })
    .from(forms)
    .where(isNull(forms.deletedAt))
    .orderBy(asc(forms.name));
  return rows.map(({ f, n, last }) => ({
    id: f.id,
    key: f.key,
    name: f.name,
    fields: f.fields as FormField[],
    consentText: f.consentText,
    successMessage: f.successMessage,
    sourceKey: f.routing.sourceKey ?? '',
    isActive: f.isActive,
    submissions: n,
    lastSubmissionAt: last ? new Date(last).toISOString() : null,
    updatedAt: f.updatedAt.toISOString(),
  }));
}

export interface SubmissionRow {
  id: string;
  createdAt: string;
  data: Record<string, unknown>;
  leadCode: string | null;
  pageUrl: string | null;
}

/** Raw submissions hold personal data: only callers with leads view may load them. */
export async function recentSubmissions(tx: Tx, formId: string, limit = 25): Promise<SubmissionRow[]> {
  const rows = await tx
    .select({ id: formSubmissions.id, createdAt: formSubmissions.createdAt, data: formSubmissions.data, pageUrl: formSubmissions.pageUrl, leadCode: leads.code })
    .from(formSubmissions)
    .leftJoin(leads, eq(leads.id, formSubmissions.leadId))
    .where(and(eq(formSubmissions.formId, formId)))
    .orderBy(desc(formSubmissions.createdAt))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString(), data: r.data, pageUrl: r.pageUrl, leadCode: r.leadCode ?? null }));
}
