// Per-channel template checks. Errors block saving or approval; warnings are shown in the editor.
import { checkFairHousing } from '@/lib/fair-housing';
import { smsSegments, toDltPattern } from '@/integrations/sms/dlt';
import { placeholders, type TemplateVariable } from './render';

export type Channel = 'whatsapp' | 'sms' | 'email';
export type Category = 'marketing' | 'utility' | 'authentication' | 'service' | 'transactional';

export interface TemplateDraft {
  channel: Channel;
  name: string;
  category: Category;
  subject?: string | null;
  body: string;
  footer?: string | null;
  variables: TemplateVariable[];
  dltTemplateId?: string | null;
  senderId?: string | null;
}

export interface TemplateLint {
  errors: string[];
  warnings: string[];
  segments?: number;
  dltPattern?: string;
}

export function lintTemplate(t: TemplateDraft): TemplateLint {
  const errors: string[] = [];
  const warnings: string[] = [];
  const text = [t.subject, t.body, t.footer].filter(Boolean).join('\n');
  if (!/^[a-z0-9_]{3,60}$/.test(t.name)) errors.push('Name: 3 to 60 lower-case letters, digits or underscores');
  if (!t.body.trim()) errors.push('Body is empty');
  if (text.includes('\u2014')) errors.push('Replace the em dash with a comma or full stop');
  for (const issue of checkFairHousing(text)) errors.push(`Fair housing: ${issue.message}`);
  const declared = new Set(t.variables.map((v) => v.key));
  const missingFallback = t.variables.filter((v) => !v.fallback.trim()).map((v) => v.key);
  if (missingFallback.length) warnings.push(`Add a fallback for ${missingFallback.join(', ')} so no message goes out with a blank`);
  for (const key of placeholders(t.body)) {
    if (!declared.has(key) && !key.includes('.') && key !== 'links' && key !== 'unsubscribe') errors.push(`{{${key}}} is not mapped to a field`);
  }

  const out: TemplateLint = { errors, warnings };
  if (t.channel === 'whatsapp') {
    if (t.body.length > 1024) errors.push('WhatsApp body is limited to 1,024 characters');
    if (/^\s*\{\{|\{\{[\w.]+\}\}\s*$/.test(t.body)) errors.push('WhatsApp rejects a body that starts or ends with a variable');
    if (t.category === 'marketing' && !/stop|opt.?out|unsubscribe/i.test(text)) warnings.push('Marketing templates should tell people how to opt out (for example "Reply STOP to opt out")');
  }
  if (t.channel === 'sms') {
    out.segments = smsSegments(t.body).segments;
    out.dltPattern = toDltPattern(t.body);
    if (out.segments > 3) warnings.push(`This SMS needs ${out.segments} parts; keep it under 3 to control cost`);
    if (!t.dltTemplateId) warnings.push('Add the DLT template id after registering the pattern on the operator portal; it cannot be sent until then');
    if (!t.senderId) warnings.push('Add the 6 character DLT header (sender id)');
    if (t.category === 'marketing' && !/stop|opt.?out/i.test(text)) warnings.push('Promotional SMS should carry an opt-out line');
  }
  if (t.channel === 'email') {
    if (!t.subject?.trim()) errors.push('Email needs a subject');
    if (t.category === 'marketing' && !t.body.includes('{{unsubscribe}}')) warnings.push('An unsubscribe link is added to the footer of marketing email automatically');
  }
  return out;
}
