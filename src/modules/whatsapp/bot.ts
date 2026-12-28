// The WhatsApp bot (whatsapp.bot job). It answers first questions from our own listings and the notes in Settings,
// then hands over: it stays quiet once a person has replied, and stops after a set number of answers.
// The gates and the hand-over are adapted from wacrm's auto-reply (MIT, see docs/third-party/wacrm-LICENSE).
import 'server-only';
import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { contacts, conversations, messages, organisations } from '@/db/schema';
import { assertAiQuota, json, llmMode, recordAiOutput } from '@/integrations/llm';
import { formatArea, formatBhk, formatINRCompact, formatRent } from '@/lib/format';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { toastUser } from '@/lib/realtime/server';
import { loadAreas } from '@/modules/ai/nl-search/service';
import { parseNlQuery } from '@/modules/ai/nl-search/parse';
import { conversationItem, publishConversation, publishOutbound, sendOutbound, type OutboundResult } from '@/modules/messaging/service';
import { listingPath, siteUrl } from '@/modules/site/urls';
import { BOT_PROMPT_VERSION, botAnswerSchema, botPrompt, botSystem, HANDOFF_TEXT, introFor, mockBotAnswer, vetAnswer, type BotContext, type BotListing } from './bot-logic';
import { botSettings, isLiveMode, waAccount, waConfig } from './connection';
import { lastRealInbound, showBlueTicks } from './receipts';

/** After a person writes, the bot leaves the chat to them for this long. */
const HUMAN_HOURS = 12;

export type BotOutcome = 'replied' | 'handed_over' | 'skipped';
type Job = QueuePayloads['whatsapp.bot'];

interface Ready {
  ctx: BotContext;
  first: boolean;
  capped: boolean;
}

/** Null when the bot should stay quiet. Runs before the AI call and again before sending, since people can step in meanwhile. */
async function gate(tx: Tx, job: Job): Promise<{ sent: number; instructions: string; maxReplies: number; contactId: string | null } | null> {
  const bot = botSettings(waConfig(await waAccount(tx)));
  if (!bot.enabled || (isLiveMode() && llmMode() !== 'live')) return null;
  const [c] = await tx
    .select({ status: conversations.status, pausedAt: conversations.botPausedAt, contactId: conversations.contactId, dnc: contacts.doNotContact })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(and(eq(conversations.id, job.conversationId), isNull(conversations.deletedAt)))
    .limit(1);
  if (!c || c.pausedAt || c.status === 'closed' || c.dnc) return null;
  const [latest] = await tx
    .select({ id: messages.id, provider: messages.provider })
    .from(messages)
    .where(and(eq(messages.conversationId, job.conversationId), eq(messages.direction, 'inbound'), isNull(messages.deletedAt)))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(1);
  if (latest?.id !== job.messageId || (isLiveMode() && latest.provider === 'mock')) return null;
  const outbound = and(eq(messages.conversationId, job.conversationId), eq(messages.direction, 'outbound'), eq(messages.isInternalNote, false));
  const [n] = await tx
    .select({
      // Broadcasts carry the sender's name but are not someone answering.
      human: sql<number>`count(*) filter (where ${messages.senderUserId} is not null and ${messages.broadcastId} is null and ${messages.createdAt} > now() - make_interval(hours => ${HUMAN_HOURS}))::int`,
      bot: sql<number>`count(*) filter (where ${messages.senderUserId} is null and ${messages.isAiDraft})::int`,
    })
    .from(messages)
    .where(and(outbound, gt(messages.createdAt, sql`now() - interval '24 hours'`)));
  if (n!.human > 0) return null;
  return { sent: n!.bot, instructions: bot.instructions, maxReplies: bot.maxReplies, contactId: c.contactId };
}

/** Published listings that fit what the customer wrote. Empty until they say something to go on. */
export async function listingsFor(tx: Tx, customerText: string[]): Promise<BotListing[]> {
  const where = [sql`l.is_published and l.deleted_at is null and l.status in ('available','on_hold','under_offer')`];
  const text = customerText.join('. ');
  const codes = [...new Set((text.match(/\bpp-[a-z]-\d+\b/gi) ?? []).map((c) => c.toUpperCase()))].slice(0, 3);
  if (codes.length) where.push(sql`l.code in (${sql.join(codes.map((c) => sql`${c}`), sql`, `)})`);
  else {
    const areas = await loadAreas(tx);
    // Later messages refine earlier ones, so each filter comes from the last message that mentions it.
    const parsed = customerText.map((t) => parseNlQuery(t, areas)).reverse();
    const last = <T>(pick: (q: (typeof parsed)[number]) => T[]): T[] => parsed.map(pick).find((v) => v.length) ?? [];
    const types = last((q) => q.listingTypes);
    const bhk = last((q) => q.bhk);
    const kinds = last((q) => q.propertyTypes);
    const areaIds = last((q) => q.areas).map((name) => areas.find((a) => a.name === name)?.id).filter((x): x is string => !!x);
    const max = parsed.find((q) => q.maxRupees != null)?.maxRupees;
    if (!types.length && !bhk.length && !kinds.length && !areaIds.length && max == null) return [];
    const list = (v: (string | number)[]) => sql.join(v.map((x) => sql`${x}`), sql`, `);
    if (types.length) where.push(sql`l.listing_type::text in (${list(types)})`);
    if (kinds.length) where.push(sql`l.property_type::text in (${list(kinds)})`);
    if (bhk.length) where.push(sql`least(floor(l.bhk), 4)::int in (${list(bhk)})`);
    if (areaIds.length) where.push(sql`(mm.id in (${list(areaIds)}) or mm.parent_id in (${list(areaIds)}))`);
    if (max != null) where.push(sql`(case when l.listing_type in ('rent','lease') then l.rent_paise_monthly else l.price_paise end) <= ${max * 100}`);
  }
  const rows = await tx.execute<{
    code: string; slug: string; title: string; listing_type: string; property_type: string; bhk: number | null; carpet: number | null;
    price: string | null; rent: string | null; rule: string; furnishing: string | null; area: string; area_slug: string;
  }>(sql`
    select l.code, l.slug, coalesce(nullif(l.headline, ''), l.title) as title, l.listing_type, l.property_type, l.bhk::float8 as bhk, l.carpet_sqft::float8 as carpet,
      l.price_paise as price, l.rent_paise_monthly as rent, l.display_price_rule as rule, l.furnishing, mm.name as area, mm.slug as area_slug
    from listings l join micro_markets mm on mm.id = l.micro_market_id
    where ${sql.join(where, sql` and `)}
    order by l.featured desc, l.published_at desc nulls last limit 6`);
  return rows.map((r) => {
    const rental = r.listing_type === 'rent' || r.listing_type === 'lease';
    const price = r.rule === 'on_request' ? 'Price on request' : rental && r.rent ? formatRent(Number(r.rent)) : r.price ? formatINRCompact(Number(r.price)) : 'Price on request';
    const detail = [rental ? 'For rent' : 'For sale', price, r.bhk ? formatBhk(r.bhk) : null, r.carpet ? formatArea(r.carpet, 'carpet') : null, r.furnishing?.replaceAll('_', ' '), r.area];
    return { code: r.code, title: r.title, detail: detail.filter(Boolean).join(', '), url: siteUrl(listingPath({ propertyType: r.property_type, localitySlug: r.area_slug, slug: r.slug })) };
  });
}

async function prepare(tx: Tx, job: Job): Promise<Ready | null> {
  const g = await gate(tx, job);
  if (!g) return null;
  await assertAiQuota(tx, job.orgId);
  const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, job.orgId)).limit(1);
  const [c] = await tx
    .select({ name: contacts.firstName, displayName: conversations.displayName })
    .from(conversations)
    .leftJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(eq(conversations.id, job.conversationId))
    .limit(1);
  const rows = await tx
    .select({ direction: messages.direction, body: messages.body, media: messages.media })
    .from(messages)
    .where(and(eq(messages.conversationId, job.conversationId), eq(messages.isInternalNote, false), isNull(messages.deletedAt), or(eq(messages.direction, 'inbound'), sql`${messages.status} <> 'failed'`)))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(12);
  const thread = rows.reverse().map((m) => ({ from: m.direction === 'inbound' ? ('customer' as const) : ('us' as const), text: m.body ?? (m.media.length ? '[sent a file]' : '') })).filter((m) => m.text);
  const listings = await listingsFor(tx, thread.filter((m) => m.from === 'customer').map((m) => m.text));
  return {
    ctx: { orgName: org?.name ?? 'our office', customerName: c?.name ?? c?.displayName ?? null, instructions: g.instructions, listings, thread },
    first: g.sent === 0,
    capped: g.sent >= g.maxReplies,
  };
}

/** Send in the bot's name, unless someone stepped in or the customer wrote again while we were thinking. */
async function sendAsBot(job: Job, text: string, handoffNote: string | null, record?: (tx: Tx) => Promise<unknown>): Promise<BotOutcome> {
  const out = await withOrg({ orgId: job.orgId }, async (tx) => {
    await tx.execute(sql`select id from conversations where id = ${job.conversationId} for update`);
    if (!(await gate(tx, job))) return null;
    const sender = { orgId: job.orgId, userId: null, fullName: null, bot: true };
    const sent: OutboundResult[] = [await sendOutbound(tx, sender, job.conversationId, { kind: 'text', body: text, aiDraft: true })];
    if (handoffNote) {
      sent.push(await sendOutbound(tx, sender, job.conversationId, { kind: 'note', body: `The bot handed this chat over. ${handoffNote}` }));
      await tx.update(conversations).set({ botPausedAt: new Date() }).where(eq(conversations.id, job.conversationId));
    }
    await record?.(tx);
    return { sent, conversation: (await conversationItem(tx, job.conversationId))! };
  });
  if (!out) return 'skipped';
  for (const r of out.sent) await publishOutbound(job.orgId, { ...r, conversation: out.conversation });
  if (handoffNote) await alertAssignee(job.orgId, out.conversation, handoffNote);
  return handoffNote ? 'handed_over' : 'replied';
}

async function alertAssignee(orgId: string, c: Awaited<ReturnType<typeof conversationItem>>, why: string): Promise<void> {
  if (!c) return;
  await publishConversation(orgId, c);
  if (c.assignedUserId) await toastUser(c.assignedUserId, { title: `${c.contactName} needs a reply`, description: why.slice(0, 100), tone: 'warning' });
}

/** The bot could not answer: say nothing to the customer, tell the team, and stay out of the chat. */
async function standDown(job: Job, why: string): Promise<BotOutcome> {
  const c = await withOrg({ orgId: job.orgId }, async (tx) => {
    if (!(await gate(tx, job))) return null;
    await sendOutbound(tx, { orgId: job.orgId, userId: null, fullName: null, bot: true }, job.conversationId, { kind: 'note', body: `The bot did not answer: ${why}.` });
    await tx.update(conversations).set({ botPausedAt: new Date() }).where(eq(conversations.id, job.conversationId));
    return conversationItem(tx, job.conversationId);
  });
  if (!c) return 'skipped';
  await alertAssignee(job.orgId, c, `The bot did not answer: ${why}`);
  return 'handed_over';
}

export async function runBot(job: Job): Promise<BotOutcome> {
  let ready: Ready | null;
  try {
    ready = await withOrg({ orgId: job.orgId }, (tx) => prepare(tx, job));
  } catch (e) {
    return standDown(job, e instanceof Error ? e.message : 'something went wrong');
  }
  if (!ready) return 'skipped';
  const { ctx } = ready;
  if (ready.capped) return sendAsBot(job, HANDOFF_TEXT, 'It reached its reply limit for this chat.');

  const seen = await withOrg({ orgId: job.orgId }, (tx) => lastRealInbound(tx, job.conversationId));
  if (seen) await showBlueTicks(job.orgId, seen, true);
  try {
    const r = await json(
      { task: 'whatsapp_bot', promptVersion: BOT_PROMPT_VERSION, system: botSystem(ctx), prompt: botPrompt(ctx), maxTokens: 3000, effort: 'low' },
      { schema: botAnswerSchema, mock: () => mockBotAnswer(ctx) },
    );
    const vetted = r.data.action === 'reply' ? vetAnswer(r.data, ctx) : null;
    const handoff = !vetted ? r.data.text.trim().slice(0, 300) || 'The customer needs a person.' : vetted.ok ? null : `It could not answer safely: ${vetted.reason}.`;
    const body = vetted?.ok ? vetted.text : HANDOFF_TEXT;
    return await sendAsBot(job, ready.first ? `${introFor(ctx.orgName)}\n\n${body}` : body, handoff, (tx) =>
      recordAiOutput(tx, {
        orgId: job.orgId, userId: null, kind: 'reply_draft', subjectType: null, subjectId: null, usage: r, status: 'auto_applied',
        output: { ...r.data, conversationId: job.conversationId, sentByBot: true },
        inputRefs: [{ table: 'messages', id: job.messageId, fields: ['body'] }],
      }),
    );
  } catch (e) {
    return standDown(job, e instanceof Error ? e.message.replace(/\.$/, '') : 'something went wrong');
  }
}
