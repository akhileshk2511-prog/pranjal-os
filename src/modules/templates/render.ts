// Template rendering, shared by client previews and server sends. Placeholders are {{key}}.
// A key maps to a merge field via the template's variables list; a key that is itself a field path
// (e.g. {{contact.firstName}}) resolves directly. Missing values use the fallback, never a blank.

export interface TemplateVariable {
  key: string;
  field: string;
  fallback: string;
}

export const MERGE_FIELDS = [
  { field: 'contact.firstName', label: 'First name', sample: 'Rohan' },
  { field: 'contact.fullName', label: 'Full name', sample: 'Rohan Mehta' },
  { field: 'agent.firstName', label: 'Agent first name', sample: 'Asha' },
  { field: 'agent.fullName', label: 'Agent name', sample: 'Asha Iyer' },
  { field: 'agent.phone', label: 'Agent phone', sample: '+91 90000 01234' },
  { field: 'org.name', label: 'Company name', sample: 'Pranjal Properties' },
  { field: 'lead.code', label: 'Lead code', sample: 'L-1042' },
  { field: 'listing.title', label: 'Listing title', sample: '2 BHK in Lokhandwala' },
  { field: 'listing.price', label: 'Listing price', sample: '₹1.25 Cr' },
  { field: 'listing.area', label: 'Listing locality', sample: 'Lokhandwala' },
  { field: 'listing.link', label: 'Listing link', sample: 'https://example.com/s/Ab12Cd34' },
  { field: 'links', label: 'Shared listing links', sample: '1. 2 BHK in Lokhandwala, ₹1.25 Cr\nhttps://example.com/s/Ab12Cd34' },
  { field: 'unsubscribe', label: 'Unsubscribe link', sample: 'https://example.com/u/abc' },
] as const;

export type MergeField = (typeof MERGE_FIELDS)[number]['field'];
export type MergeContext = Partial<Record<MergeField, string | null | undefined>>;

export const SAMPLE_CONTEXT: MergeContext = Object.fromEntries(MERGE_FIELDS.map((f) => [f.field, f.sample]));

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Keys used in a body, in order of first appearance. */
export function placeholders(body: string): string[] {
  const seen = new Set<string>();
  for (const m of body.matchAll(PLACEHOLDER)) seen.add(m[1]!);
  return [...seen];
}

export function renderTemplate(body: string, ctx: MergeContext, variables: TemplateVariable[] = []): string {
  const byKey = new Map(variables.map((v) => [v.key, v]));
  return body.replace(PLACEHOLDER, (_m, key: string) => {
    const v = byKey.get(key);
    const field = (v?.field ?? key) as MergeField;
    const value = ctx[field];
    if (value != null && String(value).trim() !== '') return String(value);
    return v?.fallback ?? '';
  });
}

/** Resolved values in placeholder order, for providers that take positional parameters. */
export function templateParams(body: string, ctx: MergeContext, variables: TemplateVariable[] = []): string[] {
  return placeholders(body).map((key) => renderTemplate(`{{${key}}}`, ctx, variables));
}

/** WhatsApp Cloud API templates use numbered parameters: {{first_name}} becomes {{1}}. */
export function toWhatsAppNumbered(body: string): { body: string; order: string[] } {
  const order = placeholders(body);
  return { body: body.replace(PLACEHOLDER, (_m, key: string) => `{{${order.indexOf(key) + 1}}}`), order };
}

/** First name from a full name, for greetings. */
export function firstNameOf(fullName: string | null | undefined): string | null {
  const f = fullName?.trim().split(/\s+/)[0];
  return f ? f : null;
}

/** Minimal HTML for an email body written as plain text with blank-line paragraphs. */
export function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const linkify = (s: string) => s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${linkify(esc(p)).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
