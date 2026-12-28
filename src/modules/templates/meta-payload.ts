// Our template in the shape Meta wants for approval. Pure, unit tested.
import type { MetaTemplatePayload } from '@/integrations/whatsapp/meta-admin';
import { MERGE_FIELDS, toWhatsAppNumbered, type TemplateVariable } from './render';

export interface TemplateForMeta {
  name: string;
  language: string;
  category: string;
  body: string;
  footer: string | null;
  variables: TemplateVariable[];
  buttons: { kind: 'quick_reply' | 'url' | 'call'; label: string; value?: string }[];
}

const oneLine = (s: string): string => s.replace(/\s*\n\s*/g, ' | ').trim();

/** Meta reviews templates with example values, so each placeholder needs one. */
function example(key: string, vars: TemplateVariable[]): string {
  const field = vars.find((v) => v.key === key)?.field ?? key;
  return oneLine(MERGE_FIELDS.find((f) => f.field === field)?.sample ?? vars.find((v) => v.key === key)?.fallback ?? '') || 'Sample';
}

export function metaTemplatePayload(t: TemplateForMeta): MetaTemplatePayload {
  if (t.category === 'authentication') throw new Error('Login code templates have their own format at Meta. Create it in WhatsApp Manager.');
  const { body, order } = toWhatsAppNumbered(t.body);
  const components: Record<string, unknown>[] = [
    { type: 'BODY', text: body, ...(order.length ? { example: { body_text: [order.map((k) => example(k, t.variables))] } } : {}) },
  ];
  if (t.footer) components.push({ type: 'FOOTER', text: t.footer });
  if (t.buttons.length) {
    components.push({
      type: 'BUTTONS',
      buttons: t.buttons.slice(0, 10).map((b) =>
        b.kind === 'url' ? { type: 'URL', text: b.label, url: b.value } : b.kind === 'call' ? { type: 'PHONE_NUMBER', text: b.label, phone_number: b.value } : { type: 'QUICK_REPLY', text: b.label },
      ),
    });
  }
  return { name: t.name, language: t.language, category: t.category === 'marketing' ? 'MARKETING' : 'UTILITY', components };
}

export type Approval = 'approved' | 'pending' | 'rejected' | 'paused';

export function approvalFromMeta(status: string): Approval {
  const s = status.toUpperCase();
  // Flagged is a quality warning; the template still sends.
  if (s === 'APPROVED' || s === 'REINSTATED' || s === 'FLAGGED') return 'approved';
  if (s === 'REJECTED') return 'rejected';
  if (s === 'PAUSED' || s === 'DISABLED') return 'paused';
  return 'pending';
}

export function rejectionText(reason: string | null | undefined): string | null {
  if (!reason || reason === 'NONE') return null;
  const known: Record<string, string> = {
    INVALID_FORMAT: 'Meta could not read the format. Check the variables and that the text does not start or end with one.',
    TAG_CONTENT_MISMATCH: 'The text does not fit its category. A utility template cannot carry offers.',
    INCORRECT_CATEGORY: 'The text does not fit its category. A utility template cannot carry offers.',
    ABUSIVE_CONTENT: 'Meta found the content abusive.',
    PROMOTIONAL: 'Meta found this too promotional for its category.',
    SCAM: 'Meta flagged this as a possible scam.',
  };
  return known[reason.toUpperCase()] ?? `Meta's reason: ${reason.toLowerCase().replaceAll('_', ' ')}`;
}
