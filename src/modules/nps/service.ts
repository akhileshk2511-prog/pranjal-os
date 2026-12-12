// NPS surveys (F11.7): one token per survey, sent as a WhatsApp service message (email as fallback).
import 'server-only';
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { eligibilityOf, loadFacts, type ContactFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';

export const newSurveyToken = () => randomBytes(18).toString('base64url');

export function surveyUrl(token: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return `${base}/nps/${token}`;
}

export interface SendSurveyInput {
  contactId: string;
  leadId?: string | null;
  visitId?: string | null;
  dealId?: string | null;
}

export type SendSurveyResult = { ok: true; id: string; token: string; channel: 'whatsapp' | 'email' } | { ok: false; reason: string };

export async function sendSurvey(tx: Tx, orgId: string, actorUserId: string | null, i: SendSurveyInput): Promise<SendSurveyResult> {
  // One open survey per contact per 30 days, so nobody is asked twice for the same experience.
  const [recent] = (await tx.execute(sql`
    select 1 from feedback_responses where contact_id = ${i.contactId} and kind = 'nps' and deleted_at is null and created_at > now() - interval '30 days' limit 1`)) as unknown as unknown[];
  if (recent) return { ok: false, reason: 'Already asked in the last 30 days' };
  let channel: 'whatsapp' | 'email' | null = null;
  let reason = 'No valid number or email';
  let facts: ContactFacts | undefined;
  for (const ch of ['whatsapp', 'email'] as const) {
    const f = (await loadFacts(tx, ch, [i.contactId])).get(i.contactId);
    const e = eligibilityOf(ch, 'service', f);
    if (e.ok && f) {
      channel = ch;
      facts = f;
      break;
    }
    if (!e.ok) reason = SKIP_LABEL[e.reason];
  }
  if (!channel || !facts?.address) return { ok: false, reason };
  const token = newSurveyToken();
  const [row] = (await tx.execute(sql`
    insert into feedback_responses (organisation_id, kind, contact_id, lead_id, deal_id, visit_id, token, created_by)
    values (${orgId}, 'nps', ${i.contactId}, ${i.leadId ?? null}, ${i.dealId ?? null}, ${i.visitId ?? null}, ${token}, ${actorUserId})
    returning id`)) as unknown as { id: string }[];
  const first = facts.firstName ?? facts.fullName.split(' ')[0] ?? 'there';
  const link = surveyUrl(token);
  const body = `Hi ${first}, thank you for choosing Pranjal Properties. On a scale of 0 to 10, how likely are you to recommend us to a friend? It takes 10 seconds: ${link}`;
  await sendOutbound(tx, {
    orgId, actorUserId, channel, contactId: i.contactId, leadId: i.leadId ?? null, address: facts.address, body,
    ...(channel === 'email' ? { subject: 'How did we do?', html: `<p>${body.replace(link, `<a href="${link}">${link}</a>`)}</p>` } : {}),
  });
  return { ok: true, id: row!.id, token, channel };
}
