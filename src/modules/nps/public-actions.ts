'use server';
// Public NPS answer behind /nps/{token}. No login: the unguessable token is the credential. Rate limited.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ownerDb, withOrg } from '@/db/client';
import { requestMeta } from '@/lib/auth';
import { writeAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';

const input = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), score: z.number().int().min(0).max(10), comment: z.string().trim().max(1000).nullable().default(null) });

export async function submitNps(raw: z.input<typeof input>): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = input.safeParse(raw);
  if (!p.success) return { ok: false, error: 'Please pick a score from 0 to 10' };
  const meta = await requestMeta();
  if (!(await rateLimit(`nps:${p.data.token}`, 5, 10 * 60_000)).ok || !(await rateLimit(`nps-ip:${meta.ip ?? 'unknown'}`, 30, 10 * 60_000)).ok) {
    return { ok: false, error: 'Too many attempts. Please try again in a few minutes.' };
  }
  const [hit] = (await ownerDb().execute(sql`select id, organisation_id as "orgId" from feedback_responses where token = ${p.data.token} and deleted_at is null limit 1`)) as unknown as { id: string; orgId: string }[];
  if (!hit) return { ok: false, error: 'This survey link is not valid any more' };
  return withOrg({ orgId: hit.orgId }, async (tx) => {
    const [row] = (await tx.execute(sql`
      update feedback_responses set score = ${p.data.score}, comment = ${p.data.comment}, submitted_at = now(), updated_at = now()
      where id = ${hit.id} and submitted_at is null returning id`)) as unknown as { id: string }[];
    if (!row) return { ok: false as const, error: 'Thanks, we already have your answer' };
    await writeAudit(tx, { orgId: hit.orgId, actorType: 'portal_user', actorId: null, action: 'update', entityType: 'feedback_responses', entityId: hit.id, summary: `NPS answer ${p.data.score}`, ip: meta.ip, userAgent: meta.userAgent });
    return { ok: true as const };
  });
}
