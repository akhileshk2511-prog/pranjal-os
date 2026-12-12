// Cache expiry from outside a request (the pg-boss worker): POST the tags to the web server, which owns
// the Next cache. Signed with AUTH_SECRET so nobody else can flush the site cache.
import { createHmac, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'cms-revalidate';

export function revalidateSignature(body: string): string {
  return createHmac('sha256', process.env.AUTH_SECRET ?? 'dev-secret').update(`${PURPOSE}:${body}`).digest('hex');
}

export function verifyRevalidateSignature(body: string, sig: string | null): boolean {
  if (!sig) return false;
  const want = Buffer.from(revalidateSignature(body));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function appInternalUrl(): string {
  return (process.env.APP_INTERNAL_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

/** Best effort: the page is already published in the database; cache entries also expire on their own. */
export async function requestRevalidate(tags: string[]): Promise<boolean> {
  if (!tags.length) return true;
  const body = JSON.stringify({ tags });
  try {
    const res = await fetch(`${appInternalUrl()}/api/cms/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-revalidate-signature': revalidateSignature(body) },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch (e) {
    console.warn('[cms] revalidate request failed', (e as Error).message);
    return false;
  }
}
