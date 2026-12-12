import 'server-only';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { broadcasts, messageTemplates, microMarkets, segments, tags } from '@/db/schema';
import type { AudienceOptions } from './components/audience-picker';

export async function audienceOptions(tx: Tx): Promise<AudienceOptions> {
  const t = await tx
    .select({ id: tags.id, name: tags.name, count: sql<number>`(select count(*)::int from taggings g where g.tag_id = "tags"."id")` })
    .from(tags)
    .where(isNull(tags.deletedAt))
    .orderBy(asc(tags.name));
  const mm = await tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name));
  // M11: saved segments (not the frozen audiences broadcasts make for themselves).
  const seg = await tx
    .select({ id: segments.id, name: segments.name, count: segments.memberCount })
    .from(segments)
    .where(and(isNull(segments.deletedAt), sql`coalesce(${segments.definition}->>'source', '') <> 'broadcast'`))
    .orderBy(asc(segments.name));
  return { tags: t, microMarkets: mm, segments: seg };
}

export async function broadcastTemplates(tx: Tx) {
  return tx
    .select({ id: messageTemplates.id, name: messageTemplates.name, channel: messageTemplates.channel, category: messageTemplates.category, approval: messageTemplates.approval, body: messageTemplates.body, variables: messageTemplates.variables, footer: messageTemplates.footer })
    .from(messageTemplates)
    .where(and(isNull(messageTemplates.deletedAt), sql`${messageTemplates.channel} in ('whatsapp', 'sms')`))
    .orderBy(asc(messageTemplates.name));
}

export async function getBroadcast(tx: Tx, id: string) {
  const [r] = await tx
    .select({ b: broadcasts, templateName: messageTemplates.name, templateBody: messageTemplates.body })
    .from(broadcasts)
    .leftJoin(messageTemplates, eq(messageTemplates.id, broadcasts.templateId))
    .where(and(eq(broadcasts.id, id), isNull(broadcasts.deletedAt)))
    .limit(1);
  return r ?? null;
}
