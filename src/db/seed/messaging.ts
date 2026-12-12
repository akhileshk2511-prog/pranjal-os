// M7 seed: unified inbox. Canned replies, three approved WhatsApp templates (prefixed inbox_ so the templates
// module's own seed can add more), and conversations across WhatsApp, Instagram, website chat, email and SMS on
// seeded leads: some inside the 24 hour window, some outside, some unread, a few unassigned and a few closed.
// Only fake numbers (the seeded +91 90000 range and +91 90000 7XXXX for unknown senders) and example handles.
// Re-runnable on its own: it removes only the conversations it created (external_thread_id 'seed:m7').
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { cannedReplies, contacts, conversations, leads, messages, messageTemplates } = schema;
type Channel = (typeof conversations.$inferInsert)['channel'];

const SEED_TAG = 'seed:m7';

export const SEED_CANNED: { title: string; shortcut: string; body: string }[] = [
  { title: 'Greeting', shortcut: 'hi', body: 'Hi, thanks for reaching out. How can I help you today?' },
  { title: 'Share requirement', shortcut: 'req', body: 'Could you share your budget, preferred area and BHK? I will shortlist homes that fit.' },
  { title: 'Visit slots', shortcut: 'visit', body: 'Happy to show you the home. Would Saturday at 11 am or Sunday at 4 pm suit you?' },
  { title: 'Documents for rent', shortcut: 'docs', body: 'For the rental agreement we will need PAN, Aadhaar and a recent photo of each tenant.' },
  { title: 'Call back', shortcut: 'call', body: 'I will call you shortly. Is now a good time?' },
  { title: 'Photos coming', shortcut: 'pics', body: 'Sharing more photos and a short video in a few minutes.' },
  { title: 'Checking with owner', shortcut: 'owner', body: 'Let me check this with the owner and get back to you today.' },
  { title: 'Thanks', shortcut: 'ty', body: 'Thank you. Let me know if anything else comes up.' },
];

export const SEED_TEMPLATES = [
  {
    name: 'inbox_follow_up',
    category: 'utility' as const,
    body: 'Hi {{1}}, following up on your enquiry {{2}}. Reply here and {{3}} will help you with the next step.',
    variables: [
      { key: '1', field: 'contact.firstName', fallback: 'there' },
      { key: '2', field: 'lead.code', fallback: 'with us' },
      { key: '3', field: 'agent.firstName', fallback: 'our team' },
    ],
  },
  {
    name: 'inbox_visit_reminder',
    category: 'utility' as const,
    body: 'Hi {{1}}, a reminder about your home visit. Reply YES to confirm or tell us a better time.',
    variables: [{ key: '1', field: 'contact.firstName', fallback: 'there' }],
  },
  {
    name: 'inbox_reopen_chat',
    category: 'marketing' as const,
    body: 'Hi {{1}}, new homes matching your search are available. Reply to see them.',
    variables: [{ key: '1', field: 'contact.firstName', fallback: 'there' }],
  },
];

type Line = [dir: 'in' | 'out', text: string, note?: true];
const SCRIPTS: Line[][] = [
  [['in', 'Hi, is the 2 BHK in Lokhandwala still available?'], ['out', 'Hi, yes it is. Would you like to see it this weekend?'], ['in', 'Saturday morning works.']],
  [['in', 'What is the final rent for the Oshiwara flat?'], ['out', 'Let me check this with the owner and get back to you today.'], ['out', 'Owner is open to a small revision for a family. Shall we visit first?', true], ['in', 'Okay, please confirm a time.']],
  [['out', 'Hi, sharing three options that match your budget.'], ['in', 'Thanks. Can you send more photos of the second one?']],
  [['in', 'Is the society pet friendly?'], ['out', 'Checking with the society office and will update you.']],
  [['out', 'Hi, following up on your enquiry. Are you still looking?'], ['in', 'Yes, but budget is tight this month.'], ['out', 'Understood. I will keep an eye out and ping you.']],
  [['in', 'Can I get a call after 6 pm?'], ['out', 'Sure, will call you at 6:30 pm.']],
  [['in', 'Please share the brochure for 3 BHK options.']],
  [['in', 'Hello, I want a 1 BHK near Andheri station for rent.'], ['out', 'Could you share your budget and move-in month?'], ['in', 'Around 45k, from next month.']],
];

const H = 3_600_000;

export async function seedMessaging(db: SeedDb, core: { orgId: string; userIds: Record<string, string> }) {
  const orgId = core.orgId;
  const by = core.userIds.meghna ?? null;

  // Clean up an earlier run of this seed only.
  await db.delete(conversations).where(and(eq(conversations.organisationId, orgId), eq(conversations.externalThreadId, SEED_TAG)));
  await db.delete(cannedReplies).where(and(eq(cannedReplies.organisationId, orgId), inArray(cannedReplies.shortcut, SEED_CANNED.map((c) => c.shortcut))));

  await db.insert(cannedReplies).values(SEED_CANNED.map((c) => ({ organisationId: orgId, createdBy: by, title: c.title, shortcut: c.shortcut, body: c.body })));
  await db
    .insert(messageTemplates)
    .values(SEED_TEMPLATES.map((t) => ({ organisationId: orgId, createdBy: by, channel: 'whatsapp' as const, name: t.name, category: t.category, language: 'en', body: t.body, variables: t.variables, approval: 'approved' as const, providerTemplateId: `mock_${t.name}` })))
    .onConflictDoNothing();

  // Leads with a fake number, newest first; Asha gets a good share so the agent demo has a full inbox.
  const pool = await db
    .select({ id: leads.id, ownerUserId: leads.ownerUserId, contactId: leads.contactId, phone: contacts.primaryPhone, email: contacts.primaryEmail })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(eq(leads.organisationId, orgId), isNull(leads.deletedAt), isNotNull(contacts.primaryPhone), eq(contacts.doNotContact, false), sql`${contacts.primaryPhone} like '+9190000%'`))
    .orderBy(desc(leads.createdAt))
    .limit(400);
  const asha = core.userIds.asha;
  const ashaLeads = pool.filter((l) => l.ownerUserId === asha).slice(0, 8);
  const others = pool.filter((l) => l.ownerUserId !== asha);
  const picked = [...ashaLeads, ...others.slice(0, 26 - ashaLeads.length)];
  const usedPhones = new Set<string>();

  type Spec = { channel: Channel; address: string; leadId: string | null; contactId: string | null; assignedUserId: string | null; script: Line[]; lastInboundHoursAgo: number; unread: number; closed: boolean };
  const specs: Spec[] = [];
  picked.forEach((l, i) => {
    if (!l.phone || usedPhones.has(l.phone)) return;
    usedPhones.add(l.phone);
    const script = SCRIPTS[i % SCRIPTS.length]!;
    const endsInbound = script[script.length - 1]![0] === 'in';
    specs.push({
      channel: i % 9 === 4 && l.email ? 'email' : i % 13 === 7 ? 'sms' : 'whatsapp',
      address: i % 9 === 4 && l.email ? l.email.toLowerCase() : l.phone,
      leadId: l.id,
      contactId: l.contactId,
      assignedUserId: l.ownerUserId,
      script,
      // Half inside the 24 hour window, half outside it (templates only).
      lastInboundHoursAgo: i % 2 === 0 ? 1 + (i % 7) * 2 : 30 + i * 3,
      unread: endsInbound && i % 3 !== 2 ? 1 + (i % 2) : 0,
      closed: i % 11 === 10,
    });
  });
  // Unknown WhatsApp senders, unassigned.
  for (let k = 0; k < 4; k++) {
    specs.push({ channel: 'whatsapp', address: `+91900007${String(1000 + k * 37).padStart(4, '0')}`, leadId: null, contactId: null, assignedUserId: null, script: [['in', ['Hi, saw your listing. Is it available?', 'Do you have shops for rent on Link Road?', 'Need a PG near Versova metro.', 'Hello']![k]!]], lastInboundHoursAgo: 1 + k * 3, unread: 1, closed: false });
  }
  // Instagram DMs and website chats: no contact yet, unassigned.
  ['sea.view.seeker', 'flathunt.mumbai', 'rohit.example', 'priya.sample'].forEach((h, k) =>
    specs.push({ channel: 'instagram_dm', address: h, leadId: null, contactId: null, assignedUserId: null, script: k === 0 ? [['in', 'PRICE for the sea view flat please'], ['out', 'Thanks for asking. Share your budget and preferred area and an agent will send matching homes with prices.']] : [['in', 'Is this still available?']], lastInboundHoursAgo: 2 + k * 5, unread: k === 0 ? 0 : 1, closed: false }),
  );
  ['visitor-3f9a21', 'visitor-77b0c4'].forEach((v, k) =>
    specs.push({ channel: 'website_chat', address: v, leadId: null, contactId: null, assignedUserId: null, script: [['in', k === 0 ? 'Hi, I want to rent a 1 BHK near Andheri station.' : 'Do you handle leave and licence agreements?']], lastInboundHoursAgo: 0.5 + k, unread: 1, closed: false }),
  );

  const now = Date.now();
  let convCount = 0;
  let msgCount = 0;
  for (const s of specs) {
    const lastIn = new Date(now - s.lastInboundHoursAgo * H);
    // Lay the script out ending around the last inbound time, 7 minutes apart.
    const lastInboundIdx = s.script.map((x) => x[0]).lastIndexOf('in');
    const anchor = lastInboundIdx >= 0 ? lastIn.getTime() - lastInboundIdx * 7 * 60_000 : lastIn.getTime();
    const times = s.script.map((_, j) => new Date(anchor + j * 7 * 60_000));
    const last = s.script[s.script.length - 1]!;
    const [conv] = await db
      .insert(conversations)
      .values({
        organisationId: orgId,
        channel: s.channel,
        contactId: s.contactId,
        leadId: s.leadId,
        assignedUserId: s.assignedUserId,
        status: s.closed ? 'closed' : 'open',
        provider: 'mock',
        externalThreadId: SEED_TAG,
        channelAddress: s.address,
        lastMessageAt: times[times.length - 1]!,
        lastInboundAt: lastInboundIdx >= 0 ? times[lastInboundIdx]! : null,
        lastMessagePreview: (last[2] ? `Note: ${last[1]}` : last[1]).slice(0, 140),
        unreadCount: s.closed ? 0 : s.unread,
      })
      .onConflictDoNothing()
      .returning({ id: conversations.id });
    if (!conv) continue;
    convCount++;
    const rows = s.script.map(([dir, text, note], j) => {
      const at = times[j]!;
      const out = dir === 'out';
      const isLast = j === s.script.length - 1;
      return {
        organisationId: orgId,
        conversationId: conv.id,
        channel: s.channel,
        direction: out ? ('outbound' as const) : ('inbound' as const),
        contactId: s.contactId,
        leadId: s.leadId,
        senderUserId: out ? (s.assignedUserId ?? null) : null,
        body: text,
        isInternalNote: !!note,
        status: note ? ('sent' as const) : out ? (isLast ? ('delivered' as const) : ('read' as const)) : ('received' as const),
        provider: note ? 'internal' : 'mock',
        providerMessageId: note ? null : `seed.${conv.id}.${j}`,
        sentAt: at,
        deliveredAt: out && !note ? new Date(at.getTime() + 2000) : null,
        readAt: out && !note && !isLast ? new Date(at.getTime() + 60_000) : null,
        createdAt: at,
      };
    });
    await db.insert(messages).values(rows);
    msgCount += rows.length;
  }
  return { conversations: convCount, messages: msgCount, cannedReplies: SEED_CANNED.length, templates: SEED_TEMPLATES.length };
}
