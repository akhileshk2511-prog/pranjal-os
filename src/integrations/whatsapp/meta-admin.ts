// WhatsApp account calls beyond sending: check a number, register it, subscribe our app, templates and media.
// The set of checks and their order is adapted from wacrm (MIT, see docs/third-party/wacrm-LICENSE).
import 'server-only';
import { graph, graphOrigin, MetaGraphError, readGraphError } from '@/integrations/meta/graph';

export interface WaPhoneInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  whatsapp_business_manager_messaging_limit?: string;
}

const id = (v: string): string => encodeURIComponent(v);

export function getPhone(token: string, phoneNumberId: string): Promise<WaPhoneInfo> {
  return graph(`${id(phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating`, { token });
}

/** Separate call: not every token may read the limit, and that must not fail the check. */
export async function getMessagingLimit(token: string, phoneNumberId: string): Promise<string | null> {
  const r = await graph<WaPhoneInfo>(`${id(phoneNumberId)}?fields=whatsapp_business_manager_messaging_limit`, { token }).catch(() => null);
  return r?.whatsapp_business_manager_messaging_limit ?? null;
}

export async function listPhones(token: string, wabaId: string): Promise<WaPhoneInfo[]> {
  return (await graph<{ data?: WaPhoneInfo[] }>(`${id(wabaId)}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100`, { token })).data ?? [];
}

/** True, false, or null when Meta will not say. A wrong secret would make us reject every webhook, so we check early. */
export async function secretMatchesToken(token: string, appSecret: string): Promise<boolean | null> {
  try {
    const app = await graph<{ id?: string }>('app?fields=id', { token });
    if (!app.id) return null;
    const r = await graph<{ data?: { app_id?: string } }>(`debug_token?input_token=${encodeURIComponent(token)}`, { token: `${app.id}|${appSecret}` });
    return r.data?.app_id === app.id ? true : null;
  } catch (e) {
    return e instanceof MetaGraphError && e.code === 190 ? false : null;
  }
}

export async function registerPhone(token: string, phoneNumberId: string, pin: string): Promise<void> {
  try {
    await graph(`${id(phoneNumberId)}/register`, { token, method: 'POST', body: { messaging_product: 'whatsapp', pin } });
  } catch (e) {
    if (e instanceof MetaGraphError && /already.*registered/i.test(e.message)) return;
    throw e;
  }
}

/** Without this Meta accepts the credentials but never sends us a message. Safe to repeat. */
export async function subscribeApp(token: string, wabaId: string): Promise<void> {
  await graph(`${id(wabaId)}/subscribed_apps`, { token, method: 'POST' });
}

export async function isSubscribed(token: string, wabaId: string): Promise<boolean> {
  return ((await graph<{ data?: unknown[] }>(`${id(wabaId)}/subscribed_apps`, { token })).data ?? []).length > 0;
}

// ---------- templates ----------
export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category?: string;
  rejected_reason?: string;
}
export interface MetaTemplatePayload {
  name: string;
  language: string;
  category: 'MARKETING' | 'UTILITY';
  components: Record<string, unknown>[];
}

/** Every template on the account, following pages. */
export async function listMetaTemplates(token: string, wabaId: string, name?: string): Promise<MetaTemplate[]> {
  const out: MetaTemplate[] = [];
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ fields: 'id,name,language,status,category,rejected_reason', limit: '100', ...(name ? { name } : {}), ...(after ? { after } : {}) });
    const r = await graph<{ data?: MetaTemplate[]; paging?: { next?: string; cursors?: { after?: string } } }>(`${id(wabaId)}/message_templates?${q}`, { token });
    out.push(...(r.data ?? []));
    after = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return out;
}

export async function createMetaTemplate(token: string, wabaId: string, payload: MetaTemplatePayload): Promise<{ id: string; status: string }> {
  const r = await graph<{ id?: string | number; status?: string }>(`${id(wabaId)}/message_templates`, { token, method: 'POST', body: payload });
  if (!r.id) throw new MetaGraphError('Meta accepted the template but gave no id. Check for updates in a minute.', 200);
  return { id: String(r.id), status: r.status ?? 'PENDING' };
}

/** Replaces the content of an existing template; Meta reviews it again. */
export async function editMetaTemplate(token: string, templateId: string, components: MetaTemplatePayload['components']): Promise<void> {
  await graph(id(templateId), { token, method: 'POST', body: { components } });
}

// ---------- media ----------
const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // the largest file WhatsApp delivers

/** The token goes with the download, so only follow links to Meta's own hosts. */
export function isMetaMediaUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (process.env.META_GRAPH_URL && u.origin === new URL(graphOrigin()).origin) return true;
    return u.protocol === 'https:' && /(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/.test(u.hostname);
  } catch {
    return false;
  }
}

export async function downloadMedia(token: string, mediaId: string): Promise<{ data: Buffer; mime: string }> {
  const meta = await graph<{ url?: string; mime_type?: string; file_size?: number }>(id(mediaId), { token });
  if (!meta.url || !isMetaMediaUrl(meta.url)) throw new Error('Meta gave no usable link for this file');
  if ((meta.file_size ?? 0) > MAX_MEDIA_BYTES) throw new Error('This file is too large');
  const res = await fetch(meta.url, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw await readGraphError(res);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_MEDIA_BYTES) throw new Error('This file is too large');
  const data = Buffer.from(await res.arrayBuffer());
  return { data, mime: (meta.mime_type ?? res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0]!.trim().toLowerCase() };
}

