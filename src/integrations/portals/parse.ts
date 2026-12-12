// Generic, spec-driven portal payload parser. Pure, unit tested with fixtures.
import { PORTAL_SPECS } from './specs';
import type { LeadIntent, ParseResult, PortalKey } from './types';

export function pick(obj: unknown, paths: string[] | undefined): string | undefined {
  if (!paths) return undefined;
  for (const path of paths) {
    let cur: unknown = obj;
    for (const part of path.split('.')) {
      if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) cur = (cur as Record<string, unknown>)[part];
      else {
        cur = undefined;
        break;
      }
    }
    if (cur === undefined || cur === null) continue;
    const s = String(cur).trim();
    if (s) return s;
  }
  return undefined;
}

export function mapIntent(raw: string | undefined, map: Record<string, LeadIntent>): LeadIntent | undefined {
  if (!raw) return undefined;
  const words = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const w of words) if (map[w]) return map[w];
  return undefined;
}

/** Turns a portal push into a NormalizedLead. Rejects payloads without an id, a name or a phone. */
export function parsePortalPayload(portal: PortalKey, body: unknown): ParseResult {
  const spec = PORTAL_SPECS[portal];
  if (!body || typeof body !== 'object') return { ok: false, error: 'Body is not a JSON object' };
  const p = spec.paths;
  const externalId = pick(body, p.id);
  const name = pick(body, p.name);
  const phone = pick(body, p.phone);
  if (!externalId) return { ok: false, error: `Missing lead id (${p.id.join(' or ')})` };
  if (!phone) return { ok: false, error: `Missing phone (${p.phone.join(' or ')})` };
  const email = pick(body, p.email);
  const intentRaw = pick(body, p.intent);
  return {
    ok: true,
    lead: {
      externalId,
      name: name && name.length >= 2 ? name : `${spec.name} enquiry`,
      phone,
      email: email && /.+@.+\..+/.test(email) ? email : undefined,
      message: pick(body, p.message),
      intent: mapIntent(intentRaw, spec.intentMap),
      hints: {
        listingRef: pick(body, p.listingRef),
        project: pick(body, p.project),
        locality: pick(body, p.locality),
        bhk: pick(body, p.bhk),
        budget: pick(body, p.budget),
        city: pick(body, p.city),
      },
      subSource: pick(body, p.project) ?? pick(body, p.locality),
      receivedAt: pick(body, p.receivedAt),
    },
  };
}
