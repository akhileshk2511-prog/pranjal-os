'use server';
// Public website form actions: enquiry, schedule a visit, callback, owner listing. Progressive enhancement:
// the forms post without JavaScript and show the same inline result. Honeypot + per-IP and per-phone limits.
import { z } from 'zod';
import { captureLead } from '@/modules/leads/capture';
import { isIndianMobile } from '@/modules/leads/capture-schema';
import { readTouches, requestMeta, setLeadCookie } from '@/lib/tracking/server';
import { enquiryLimits } from './enquiry-rate-limit';
import { getPublicListing } from './listing-queries';
import { siteOrgId } from './org';

export interface EnquiryState {
  status: 'idle' | 'ok' | 'error';
  message?: string;
  fieldErrors?: Partial<Record<'name' | 'phone' | 'email' | 'message' | 'slotDate' | 'consent', string>>;
  values?: { name?: string; phone?: string; email?: string; message?: string };
  leadCode?: string;
}

const CONSENT_TEXT =
  'I agree that Pranjal Properties may contact me about this enquiry by call, WhatsApp, SMS or email, and process my details for that purpose.';
const MARKETING_TEXT = 'Send me matching properties and updates on WhatsApp or email. I can opt out any time.';

const formSchema = z.object({
  kind: z.enum(['enquiry', 'visit_request', 'callback', 'owner_listing']).default('enquiry'),
  listingCode: z.string().regex(/^PP-[A-Z]-\d+$/i).optional().or(z.literal('').transform(() => undefined)),
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  phone: z.string().trim().refine(isIndianMobile, 'Please enter a 10 digit Indian mobile number'),
  email: z.union([z.literal(''), z.email('Please check the email address')]).optional(),
  message: z.string().trim().max(1500).optional(),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('').transform(() => undefined)),
  slot: z.enum(['morning', 'afternoon', 'evening', 'custom']).optional().or(z.literal('').transform(() => undefined)),
  consent: z.literal('on', { message: 'Please agree so we can contact you' }),
  marketing: z.literal('on').optional(),
  intent: z.enum(['buy', 'rent', 'lease', 'sell', 'let_out']).optional().or(z.literal('').transform(() => undefined)),
  pageUrl: z.string().max(2000).optional(),
});

function str(fd: FormData, k: string): string | undefined {
  const v = fd.get(k);
  return typeof v === 'string' ? v : undefined;
}

export async function submitEnquiry(_prev: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const values = { name: str(fd, 'name'), phone: str(fd, 'phone'), email: str(fd, 'email'), message: str(fd, 'message') };
  // Honeypot: real people never see or fill this field. Pretend success so bots learn nothing.
  if (str(fd, 'company_website')) return { status: 'ok', message: 'Thank you. We will call you shortly.' };

  const parsed = formSchema.safeParse({
    kind: str(fd, 'kind'),
    listingCode: str(fd, 'listingCode'),
    name: values.name,
    phone: values.phone,
    email: values.email,
    message: values.message,
    slotDate: str(fd, 'slotDate'),
    slot: str(fd, 'slot'),
    consent: str(fd, 'consent'),
    marketing: str(fd, 'marketing'),
    intent: str(fd, 'intent'),
    pageUrl: str(fd, 'pageUrl'),
  });
  if (!parsed.success) {
    const fieldErrors: EnquiryState['fieldErrors'] = {};
    for (const issue of parsed.error.issues) {
      const k = issue.path[0] as keyof NonNullable<EnquiryState['fieldErrors']>;
      if (k && !fieldErrors[k]) fieldErrors[k] = issue.message;
    }
    return { status: 'error', message: 'Please check the highlighted fields.', fieldErrors, values };
  }
  const f = parsed.data;
  if (f.kind === 'visit_request' && !f.slotDate) {
    return { status: 'error', message: 'Please pick a day for the visit.', fieldErrors: { slotDate: 'Pick a day' }, values };
  }

  const meta = await requestMeta();
  const phoneKey = f.phone.replace(/\D/g, '').slice(-10);
  if (!(await enquiryLimits.ip.take(meta.ip ?? 'unknown')) || !(await enquiryLimits.phone.take(phoneKey))) {
    return { status: 'error', message: 'Too many requests from this device. Please call or WhatsApp us instead.', values };
  }

  try {
    const orgId = await siteOrgId();
    const listing = f.listingCode ? await getPublicListing(f.listingCode.toUpperCase()) : null;
    const touches = await readTouches();
    const result = await captureLead({
      orgId,
      source: 'website',
      sourceDetail: listing ? `listing:${listing.code}` : (f.pageUrl ?? 'website form').slice(0, 200),
      kind: f.kind,
      listingId: listing?.id,
      name: f.name,
      phone: f.phone,
      email: f.email || undefined,
      message: f.message || undefined,
      intent: f.intent,
      visitSlot: f.kind === 'visit_request' && f.slotDate ? { date: f.slotDate, slot: f.slot ?? 'custom' } : undefined,
      firstTouch: touches.first,
      lastTouch: touches.last,
      landingPage: f.pageUrl,
      referrer: meta.referer,
      ip: meta.ip,
      userAgent: meta.userAgent,
      consent: {
        purposes: f.marketing ? ['data_processing', 'transactional', 'calls', 'whatsapp', 'marketing'] : ['data_processing', 'transactional', 'calls', 'whatsapp'],
        noticeVersion: 'site-v1',
        text: f.marketing ? `${CONSENT_TEXT} ${MARKETING_TEXT}` : CONSENT_TEXT,
        pageUrl: f.pageUrl,
      },
    });
    await setLeadCookie(result.leadId);
    const message =
      f.kind === 'visit_request'
        ? 'Visit requested. Our agent will confirm the time on WhatsApp shortly.'
        : f.kind === 'callback'
          ? 'Thank you. We will call you back shortly.'
          : 'Thank you. Our agent will contact you shortly.';
    return { status: 'ok', message, leadCode: result.leadCode };
  } catch (e) {
    console.error('[enquiry] capture failed', e);
    return { status: 'error', message: 'Something went wrong. Please try again, or call or WhatsApp us.', values };
  }
}
