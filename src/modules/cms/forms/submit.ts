'use server';
// Public submit for builder forms: validate against the form's fields, rate limit, capture the lead
// through captureLead (single entry point) and keep the raw submission with consent evidence.
import { createHash } from 'node:crypto';
import { withOrg } from '@/db/client';
import { forms, formSubmissions } from '@/db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import { captureLead } from '@/modules/leads/capture';
import { readTouches, requestMeta, setLeadCookie } from '@/lib/tracking/server';
import { enquiryLimits } from '@/modules/site/enquiry-rate-limit';
import { siteOrgId } from '@/modules/site/org';
import { getPublicForm } from './public';
import { validateSubmission } from './schema';

export interface CmsFormState {
  status: 'idle' | 'ok' | 'error';
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

const SKIP = new Set(['formKey', 'pagePath', 'consent', 'company_website']);

export async function submitCmsForm(_prev: CmsFormState, fd: FormData): Promise<CmsFormState> {
  const data: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === 'string' && !k.startsWith('$')) data[k] = v;
  const values = Object.fromEntries(Object.entries(data).filter(([k]) => !SKIP.has(k)));
  if (data.company_website) return { status: 'ok', message: 'Thank you. We will be in touch shortly.' };

  const key = (data.formKey ?? '').slice(0, 60);
  const form = key ? await getPublicForm(key) : null;
  if (!form) return { status: 'error', message: 'This form is not available right now. Please call or WhatsApp us.', values };
  if (data.consent !== 'on') return { status: 'error', message: 'Please check the highlighted fields.', errors: { consent: 'Please agree so we can contact you' }, values };

  const v = validateSubmission(form.fields, data);
  if (!v.ok) return { status: 'error', message: v.errors._form ?? 'Please check the highlighted fields.', errors: v.errors, values };

  const meta = await requestMeta();
  const phoneKey = v.mapped.phone.replace(/\D/g, '').slice(-10);
  if (!(await enquiryLimits.ip.take(meta.ip ?? 'unknown')) || !(await enquiryLimits.phone.take(phoneKey))) {
    return { status: 'error', message: 'Too many requests from this device. Please call or WhatsApp us instead.', values };
  }
  const pagePath = (data.pagePath ?? '').slice(0, 500);
  try {
    const orgId = await siteOrgId();
    const [def] = await withOrg({ orgId }, (tx) =>
      tx.select({ id: forms.id, routing: forms.routing, consentVersion: forms.consentVersion }).from(forms).where(and(eq(forms.key, key), isNull(forms.deletedAt))).limit(1),
    );
    if (!def) return { status: 'error', message: 'This form is not available right now.', values };
    const touches = await readTouches();
    const result = await captureLead({
      orgId,
      source: def.routing.sourceKey || 'website',
      sourceDetail: `form:${key}${pagePath ? ` ${pagePath}` : ''}`.slice(0, 200),
      kind: key === 'owner_listing' ? 'owner_listing' : 'enquiry',
      name: v.mapped.name,
      phone: v.mapped.phone,
      email: v.mapped.email,
      message: v.mapped.message,
      intent: v.mapped.intent,
      firstTouch: touches.first,
      lastTouch: touches.last,
      landingPage: pagePath || undefined,
      referrer: meta.referer,
      ip: meta.ip,
      userAgent: meta.userAgent,
      ...(def.routing.campaignId ? { campaignId: def.routing.campaignId } : {}),
      consentSource: `website_form:${key}`,
      consent: { purposes: ['data_processing', 'transactional', 'calls', 'whatsapp'], noticeVersion: def.consentVersion, text: form.consentText, pageUrl: pagePath || undefined },
    });
    await withOrg({ orgId }, (tx) =>
      tx.insert(formSubmissions).values({
        organisationId: orgId,
        formId: def.id,
        data: v.values,
        leadId: result.leadId,
        contactId: result.contactId,
        pageUrl: pagePath || null,
        utm: touches.last ? (Object.fromEntries(Object.entries(touches.last).filter(([, x]) => typeof x === 'string')) as Record<string, string>) : null,
        ipHash: meta.ip ? createHash('sha256').update(`${meta.ip}:${orgId}`).digest('hex').slice(0, 32) : null,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        consentGiven: true,
      }),
    );
    await setLeadCookie(result.leadId);
    return { status: 'ok', message: form.successMessage || 'Thank you. We will be in touch shortly.' };
  } catch (e) {
    console.error('[cms-form] submit failed', e);
    return { status: 'error', message: 'Something went wrong. Please try again, or call or WhatsApp us.', values };
  }
}
