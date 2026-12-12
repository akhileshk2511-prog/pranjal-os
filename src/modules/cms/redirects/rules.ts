// Redirect rules (F12.7). Pure: path normalisation, validation and loop detection.
import { z } from 'zod';

export const REDIRECT_CODES = [301, 302, 307, 308] as const;

/** "/Old-Page/?x=1" -> "/old-page". Query strings are not matched. */
export function normaliseFrom(input: string): string {
  let p = input.trim().replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0] ?? '';
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/{2,}/g, '/').toLowerCase();
  if (p.length > 1) p = p.replace(/\/$/, '');
  return p;
}

export function normaliseTo(input: string): string {
  const v = input.trim();
  if (/^https:\/\//i.test(v)) return v;
  // Any other scheme stays as typed so validation rejects it (never silently turned into a path).
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return v;
  return normaliseFrom(v);
}

const NEVER_FROM = /^\/(app|api|_next|auth|login|kiosk|embed|cms-preview)(\/|$)/;

export const redirectInput = z
  .object({
    id: z.uuid().optional(),
    fromPath: z.string().min(1).max(500).transform(normaliseFrom),
    toPath: z.string().min(1).max(1000).transform(normaliseTo),
    statusCode: z.coerce.number().refine((n) => (REDIRECT_CODES as readonly number[]).includes(n), 'Pick 301, 302, 307 or 308').default(301),
    isActive: z.boolean().default(true),
  })
  .superRefine((r, ctx) => {
    if (r.fromPath === '/') ctx.addIssue({ code: 'custom', path: ['fromPath'], message: 'The home page cannot be redirected' });
    if (NEVER_FROM.test(r.fromPath)) ctx.addIssue({ code: 'custom', path: ['fromPath'], message: 'This path belongs to the app and cannot be redirected' });
    if (r.fromPath === r.toPath) ctx.addIssue({ code: 'custom', path: ['toPath'], message: 'A path cannot redirect to itself' });
    if (!/^\/[a-z0-9\-._~/%]*$/.test(r.fromPath)) ctx.addIssue({ code: 'custom', path: ['fromPath'], message: 'Use a site path like /old-page' });
    if (!r.toPath.startsWith('https://') && !/^\/[a-z0-9\-._~/%]*$/.test(r.toPath)) ctx.addIssue({ code: 'custom', path: ['toPath'], message: 'Use a site path or an https:// address' });
  });

/** Follows a new rule through the existing ones; returns the loop if it would create one. */
export function findLoop(rules: { fromPath: string; toPath: string }[], next: { fromPath: string; toPath: string }): string[] | null {
  const map = new Map(rules.filter((r) => r.fromPath !== next.fromPath).map((r) => [r.fromPath, r.toPath]));
  map.set(next.fromPath, next.toPath);
  const seen = [next.fromPath];
  let cur = next.toPath;
  for (let i = 0; i < 20; i++) {
    if (cur === next.fromPath) return [...seen, cur];
    const n = map.get(cur);
    if (!n) return null;
    seen.push(cur);
    cur = n;
  }
  return [...seen, cur];
}

/** Parses pasted "from to [code]" lines (spaces, tabs or commas) for bulk import. */
export function parseBulk(text: string): { fromPath: string; toPath: string; statusCode: number }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/[\s,]+/))
    .filter((p) => p.length >= 2)
    .map(([from, to, code]) => ({ fromPath: from!, toPath: to!, statusCode: code && /^\d{3}$/.test(code) ? Number(code) : 301 }))
    .slice(0, 500);
}
