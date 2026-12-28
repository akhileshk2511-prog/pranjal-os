// One place for Meta Graph API basics: version, base URL, requests and readable errors. Used by WhatsApp, lead ads
// and conversions. Error wording and the order of the connection checks are adapted from wacrm
// (https://github.com/ArnasDon/wacrm, MIT, Copyright (c) 2026 Arnas Donauskas; see docs/third-party/wacrm-LICENSE).

/** v25.0 is supported until 29 July 2028. After a version expires Meta silently serves the next one, so keep this fresh. */
export const DEFAULT_GRAPH_VERSION = 'v25.0';

export function graphVersion(raw: string | undefined = process.env.META_GRAPH_VERSION): string {
  const v = raw?.trim();
  return v && /^v\d{1,3}\.\d$/.test(v) ? v : DEFAULT_GRAPH_VERSION;
}

/** META_GRAPH_URL points tests at a local stand-in for Meta. Leave it unset everywhere else. */
export function graphOrigin(): string {
  return (process.env.META_GRAPH_URL || 'https://graph.facebook.com').replace(/\/+$/, '');
}

export function graphBase(): string {
  return `${graphOrigin()}/${graphVersion()}`;
}

interface MetaErrorEnvelope {
  message?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
  error_user_msg?: string;
  error_data?: { details?: string } | string;
}

export class MetaGraphError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code: number | null = null,
    readonly subcode: number | null = null,
    readonly details: string | null = null,
    readonly traceId: string | null = null,
  ) {
    super(message);
    this.name = 'MetaGraphError';
  }
}

export async function readGraphError(res: Response): Promise<MetaGraphError> {
  const body = (await res.json().catch(() => ({}))) as { error?: MetaErrorEnvelope };
  const e = body.error ?? {};
  const details = e.error_user_msg ?? (typeof e.error_data === 'object' ? e.error_data?.details : undefined) ?? null;
  return new MetaGraphError(e.message ?? `Meta answered HTTP ${res.status}`, res.status, e.code ?? null, e.error_subcode ?? null, details, e.fbtrace_id ?? null);
}

const TIMEOUT_MS = 20_000;

/** JSON request to the Graph API with a bearer token. Throws MetaGraphError; the token never appears in the message. */
export async function graph<T>(path: string, o: { token: string; method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; form?: FormData; timeoutMs?: number }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${graphBase()}/${path.replace(/^\//, '')}`, {
      method: o.method ?? 'GET',
      headers: { authorization: `Bearer ${o.token}`, ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(o.form ? { body: o.form } : o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(o.timeoutMs ?? TIMEOUT_MS),
    });
  } catch {
    throw new MetaGraphError('Could not reach Meta. Check the server has internet access and try again.', 0);
  }
  if (!res.ok) throw await readGraphError(res);
  return (await res.json()) as T;
}

const RATE_LIMIT = new Set([4, 17, 32, 613, 80007, 130429, 131048, 131056]);
const TEMPORARY = new Set([1, 2, 131000, 131016, 133004, 133016]);

/** What went wrong and what to change, in plain words. */
export function explainMetaError(e: unknown): string {
  if (!(e instanceof MetaGraphError)) return e instanceof Error ? e.message : 'Something went wrong';
  if (e.httpStatus === 0) return e.message;
  const c = e.code;
  const trace = e.traceId ? ` Trace id for Meta support: ${e.traceId}.` : '';
  if (c === 190) return 'The access token has expired or is not valid. The token on the API Setup page only lasts 24 hours. Create a permanent one in Meta Business Settings, System users, Generate token.';
  if (c === 10 || c === 131005 || (c !== null && c >= 200 && c <= 299))
    return 'The access token is not allowed to do this. The system user needs whatsapp_business_messaging and whatsapp_business_management, and must be assigned to this WhatsApp account in Business Settings.';
  if (c === 33 || (c === 100 && /unsupported (get|post) request|does not exist/i.test(e.message)))
    return 'Meta cannot find that id with this token. Copy the ids again from WhatsApp, API Setup, and check the token belongs to the same business.';
  if (c === 133005 || c === 136025) return 'The two-step PIN is wrong. Use the 6 digit PIN from WhatsApp Manager, Phone numbers, Two-step verification, or reset it there.';
  if (c === 133008 || c === 133009) return 'Meta has locked PIN attempts for a while after too many wrong tries. Wait, then try again with the right PIN.';
  if (c === 133010) return 'This number is not registered with the WhatsApp Cloud API yet. Enter the 6 digit PIN and connect again.';
  if (c === 131031 || c === 368) return 'Meta has restricted this WhatsApp account. Open Account quality in Meta Business Manager to see why and appeal.';
  if (c === 131047) return 'The 24 hour window is closed. Send an approved template instead.';
  if (c === 131026) return 'This message could not be delivered. The number may not be on WhatsApp.';
  if (c === 131042) return 'Meta needs a payment method on this WhatsApp account before it will send this message.';
  if (c === 132001) return 'Meta has no approved template with this name and language. Submit it, or check for updates on the Templates page.';
  if (c === 132000 || c === 132012) return 'The template on Meta has different variables from ours. Submit it again so both match.';
  if (c === 132015 || c === 132016) return 'Meta has paused or switched off this template because of low quality.';
  if (c !== null && RATE_LIMIT.has(c)) return 'Meta is limiting how fast we can send right now. Wait a few minutes and try again.';
  if (c !== null && TEMPORARY.has(c)) return `Meta had a temporary problem. Try again in a minute.${trace}`;
  return `Meta said: ${e.details ?? e.message}${c !== null ? ` (code ${c})` : ''}.${trace}`;
}
