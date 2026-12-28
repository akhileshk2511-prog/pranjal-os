// Client-safe scope list. Kept apart from service.ts, which uses node:crypto and would pull Node polyfills
// (about 128 KB gz) into any client component that imports it.
export const API_SCOPES = ['leads:write', 'leads:read', 'listings:read', 'campaigns:read', 'whatsapp:send', 'whatsapp:read'] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const SCOPE_LABEL: Record<ApiScope, string> = {
  'leads:write': 'Create leads',
  'leads:read': 'Read leads',
  'listings:read': 'Read published listings',
  'campaigns:read': 'Read campaigns',
  'whatsapp:send': 'Send WhatsApp messages',
  'whatsapp:read': 'Read WhatsApp message status and templates',
};
