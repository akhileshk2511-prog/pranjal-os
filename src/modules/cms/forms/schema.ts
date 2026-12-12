// Forms builder model (F12.7). Pure: shared by the admin editor, the public island and the submit action.
import { z } from 'zod';
import { isIndianMobile } from '@/modules/leads/capture-schema';

export const FIELD_TYPES = ['text', 'email', 'phone', 'textarea', 'select', 'checkbox', 'date'] as const;
export const MAP_TO = ['none', 'name', 'phone', 'email', 'message', 'intent'] as const;
export const INTENTS = ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Short text', email: 'Email', phone: 'Mobile number', textarea: 'Long text', select: 'Dropdown', checkbox: 'Tick box', date: 'Date',
};
export const MAP_TO_LABEL: Record<(typeof MAP_TO)[number], string> = {
  none: 'Add to the message', name: 'Lead name', phone: 'Lead mobile', email: 'Lead email', message: 'Lead message', intent: 'Intent (buy, rent ...)',
};

export const formFieldSchema = z.object({
  name: z.string().trim().min(1).max(40).regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers and _'),
  label: z.string().trim().min(1, 'Add a label').max(120),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  mapTo: z.enum(MAP_TO).default('none'),
});
export type FormField = z.output<typeof formFieldSchema>;

export const saveFormInput = z
  .object({
    id: z.uuid().optional(),
    key: z.string().trim().min(2).max(60).regex(/^[a-z0-9_-]+$/, 'Use lowercase letters, numbers, - and _'),
    name: z.string().trim().min(2).max(120),
    fields: z.array(formFieldSchema).min(1).max(20),
    consentText: z.string().trim().min(20, 'Consent text is required (DPDP)').max(1000),
    successMessage: z.string().trim().max(300).optional(),
    sourceKey: z.string().trim().max(60).regex(/^[a-z0-9_-]*$/).optional(),
    isActive: z.boolean().default(true),
  })
  .superRefine((f, ctx) => {
    const names = new Set<string>();
    f.fields.forEach((fd, i) => {
      if (names.has(fd.name)) ctx.addIssue({ code: 'custom', path: ['fields', i, 'name'], message: 'Field names must be unique' });
      names.add(fd.name);
      if (fd.type === 'select' && !(fd.options?.length)) ctx.addIssue({ code: 'custom', path: ['fields', i, 'options'], message: 'A dropdown needs options' });
    });
    const mapped = (m: string) => f.fields.filter((x) => x.mapTo === m);
    for (const m of ['name', 'phone'] as const) {
      const hit = mapped(m);
      if (hit.length !== 1) ctx.addIssue({ code: 'custom', path: ['fields'], message: `Map exactly one required field to the lead ${m}` });
      else if (!hit[0]!.required) ctx.addIssue({ code: 'custom', path: ['fields'], message: `The ${m} field must be required` });
    }
    for (const m of ['email', 'message', 'intent'] as const) if (mapped(m).length > 1) ctx.addIssue({ code: 'custom', path: ['fields'], message: `Only one field can map to ${m}` });
  });
export type SaveFormInput = z.input<typeof saveFormInput>;

export interface PublicForm {
  key: string;
  name: string;
  fields: FormField[];
  consentText: string;
  successMessage: string | null;
}

export interface Mapped {
  name: string;
  phone: string;
  email?: string;
  message?: string;
  intent?: (typeof INTENTS)[number];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validates a public submission against the form's fields. Returns per-field errors or the mapped lead input. */
export function validateSubmission(
  fields: FormField[],
  data: Record<string, string | undefined>,
): { ok: true; values: Record<string, string | boolean>; mapped: Mapped } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const values: Record<string, string | boolean> = {};
  const extra: string[] = [];
  const mapped: Partial<Mapped> = {};
  for (const f of fields) {
    const raw = (data[f.name] ?? '').trim();
    if (f.type === 'checkbox') {
      const on = raw === 'on' || raw === 'true';
      if (f.required && !on) errors[f.name] = 'Please tick this box';
      values[f.name] = on;
      if (on && f.mapTo === 'none') extra.push(`${f.label}: yes`);
      continue;
    }
    if (!raw) {
      if (f.required) errors[f.name] = `Please fill in ${f.label.toLowerCase()}`;
      continue;
    }
    if (raw.length > (f.type === 'textarea' ? 2000 : 300)) {
      errors[f.name] = 'This is too long';
      continue;
    }
    if (f.type === 'email' && !EMAIL.test(raw)) errors[f.name] = 'Please check the email address';
    else if (f.type === 'phone' && !isIndianMobile(raw)) errors[f.name] = 'Please enter a 10 digit Indian mobile number';
    else if (f.type === 'select' && !(f.options ?? []).includes(raw)) errors[f.name] = 'Please pick an option';
    else if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) errors[f.name] = 'Please pick a date';
    if (errors[f.name]) continue;
    values[f.name] = raw;
    switch (f.mapTo) {
      case 'name':
        if (raw.length < 2) errors[f.name] = 'Please enter your name';
        mapped.name = raw;
        break;
      case 'phone':
        mapped.phone = raw;
        break;
      case 'email':
        if (!EMAIL.test(raw)) errors[f.name] = 'Please check the email address';
        mapped.email = raw;
        break;
      case 'message':
        mapped.message = raw;
        break;
      case 'intent': {
        const v = raw.toLowerCase().replace(/\s+/g, '_');
        if ((INTENTS as readonly string[]).includes(v)) mapped.intent = v as Mapped['intent'];
        else extra.push(`${f.label}: ${raw}`);
        break;
      }
      default:
        extra.push(`${f.label}: ${raw}`);
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!mapped.name || !mapped.phone) return { ok: false, errors: { _form: 'This form is missing a name or mobile field' } };
  const message = [mapped.message, ...extra].filter(Boolean).join('\n').slice(0, 2000);
  return { ok: true, values, mapped: { ...(mapped as Mapped), ...(message ? { message } : {}) } };
}

export const DEFAULT_CONSENT =
  'I agree that the team may contact me about this request by call, WhatsApp, SMS or email, and process my details for that purpose.';
