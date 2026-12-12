// M7 lane B seed: message templates for shares, broadcasts and email (WhatsApp, SMS with placeholder DLT ids, email),
// marketing consent on most seeded lead contacts (a few withdrawn and a few opted out), and three contact tags
// for broadcast audiences. DLT ids and headers are placeholders, not registered with any operator.
// Idempotent: safe to run on its own (pnpm tsx scripts/seed-templates.ts) without a full reseed.
import { and, eq, inArray, isNull, like, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { contactConsents, contacts, leads, messageTemplates, suppressionList, taggings, tags } = schema;
type Tpl = typeof messageTemplates.$inferInsert;

const FIRST = { key: 'first_name', field: 'contact.firstName', fallback: 'there' };
const AGENT = { key: 'agent_name', field: 'agent.fullName', fallback: 'Pranjal Properties' };

export const LANE_B_TEMPLATES: Omit<Tpl, 'organisationId'>[] = [
  {
    channel: 'whatsapp', name: 'listing_share', category: 'utility', approval: 'approved', providerTemplateId: 'mock_listing_share',
    body: 'Hi {{first_name}}, here are the homes we discussed: {{links}} Reply here and {{agent_name}} will fix a visit.',
    variables: [FIRST, AGENT, { key: 'links', field: 'links', fallback: '' }],
  },
  {
    channel: 'whatsapp', name: 'new_listing_alert', category: 'marketing', approval: 'approved', providerTemplateId: 'mock_new_listing_alert',
    body: 'Hi {{first_name}}, new homes just came in around Andheri West that may suit you. Reply YES and {{agent_name}} will send the details.',
    footer: 'Reply STOP to opt out', variables: [FIRST, AGENT],
  },
  {
    channel: 'whatsapp', name: 'price_drop_alert', category: 'marketing', approval: 'pending',
    body: 'Hi {{first_name}}, the owner of a home you looked at has reduced the price. Want the new numbers?',
    footer: 'Reply STOP to opt out', variables: [FIRST],
  },
  {
    channel: 'whatsapp', name: 'festive_greeting', category: 'marketing', approval: 'draft',
    body: 'Hi {{first_name}}, warm wishes from all of us at {{org_name}}. If a move is on your mind this season, we are a message away.',
    footer: 'Reply STOP to opt out', variables: [FIRST, { key: 'org_name', field: 'org.name', fallback: 'Pranjal Properties' }],
  },
  {
    channel: 'sms', name: 'listing_share_sms', category: 'service', approval: 'approved', dltTemplateId: '1007000000000000101', senderId: 'PRNJAL',
    body: 'Hi {{first_name}}, homes shared by {{agent_name}}: {{links}} Pranjal Properties',
    variables: [FIRST, AGENT, { key: 'links', field: 'links', fallback: '' }],
  },
  {
    channel: 'sms', name: 'visit_reminder_sms', category: 'service', approval: 'approved', dltTemplateId: '1007000000000000102', senderId: 'PRNJAL',
    body: 'Hi {{first_name}}, reminder of your site visit with {{agent_name}} tomorrow. Reply or call to change. Pranjal Properties',
    variables: [FIRST, AGENT],
  },
  {
    channel: 'sms', name: 'new_listing_sms', category: 'marketing', approval: 'draft', senderId: '900001',
    body: 'New homes in Andheri West this week. Call {{agent_name}} to see them. Reply STOP to opt out. Pranjal Properties',
    variables: [AGENT],
  },
  {
    channel: 'email', name: 'listing_share_email', category: 'utility', approval: 'approved', subject: 'Homes picked for you, {{first_name}}',
    body: 'Hi {{first_name}},\n\nHere are the homes we spoke about:\n\n{{links}}\n\nReply to this email to fix a visit.\n\n{{agent_name}}',
    variables: [FIRST, AGENT, { key: 'links', field: 'links', fallback: '' }],
  },
  {
    channel: 'email', name: 'monthly_newsletter', category: 'marketing', approval: 'approved', subject: 'This month in Andheri West',
    body: 'Hi {{first_name}},\n\nA short note on what moved in Andheri West this month, and a few homes worth a look.\n\n{{unsubscribe}}',
    variables: [FIRST],
  },
];

export const SEED_TAGS = ['Investor', 'NRI', 'Weekend visitor'] as const;

export async function seedTemplates(db: SeedDb, core: { orgId: string; userIds: Record<string, string | undefined> }) {
  const orgId = core.orgId;
  const by = core.userIds.meghna ?? null;

  const tpl = await db
    .insert(messageTemplates)
    .values(LANE_B_TEMPLATES.map((t) => ({ ...t, organisationId: orgId, createdBy: by, language: 'en' })))
    .onConflictDoNothing()
    .returning({ id: messageTemplates.id });

  // ---- consent: one deterministic pass over the seeded lead contacts (fake numbers only)
  // contact_consents is append-only: on a re-run, keep the rows from the first run.
  const [already] = await db.select({ n: sql<number>`count(*)::int` }).from(contactConsents).where(and(eq(contactConsents.organisationId, orgId), like(contactConsents.source, 'seed:m7%')));
  const people = await db
    .selectDistinct({ id: contacts.id, phone: contacts.primaryPhone, wa: contacts.whatsappPhone, email: contacts.primaryEmail })
    .from(contacts)
    .innerJoin(leads, eq(leads.contactId, contacts.id))
    .where(and(eq(contacts.organisationId, orgId), isNull(contacts.deletedAt)))
    .orderBy(contacts.id);
  const granted: (typeof contactConsents.$inferInsert)[] = [];
  const withdrawn: (typeof contactConsents.$inferInsert)[] = [];
  const optOuts: (typeof suppressionList.$inferInsert)[] = [];
  people.forEach((p, i) => {
    if (i % 5 === 4) return; // 20% never gave marketing consent
    const at = new Date(Date.now() - (30 + (i % 60)) * 86_400_000);
    for (const purpose of ['marketing', 'whatsapp', 'email', 'sms'] as const) {
      granted.push({ organisationId: orgId, contactId: p.id, purpose, status: 'granted', source: 'seed:m7:website_form', noticeVersion: 'v1', capturedAt: at, evidence: { text: 'Send me matching homes on WhatsApp, SMS and email' } });
    }
    if (i % 23 === 7) {
      withdrawn.push({ organisationId: orgId, contactId: p.id, purpose: 'marketing', status: 'withdrawn', source: 'seed:m7:whatsapp_stop', capturedAt: new Date(at.getTime() + 10 * 86_400_000) });
    }
    if (i % 37 === 11 && (p.wa ?? p.phone)) {
      optOuts.push({ organisationId: orgId, channel: 'whatsapp', value: (p.wa ?? p.phone)!, reason: 'opt_out', source: 'seed:m7' });
    }
  });
  if (!already?.n) {
    for (let i = 0; i < granted.length; i += 1000) await db.insert(contactConsents).values(granted.slice(i, i + 1000));
    if (withdrawn.length) await db.insert(contactConsents).values(withdrawn);
  }
  if (optOuts.length) await db.insert(suppressionList).values(optOuts).onConflictDoNothing();

  // ---- tags for broadcast audiences
  await db.insert(tags).values(SEED_TAGS.map((name, i) => ({ organisationId: orgId, name, color: ['#015DA1', '#B4234A', '#0E7C4A'][i], scope: 'contact' as const }))).onConflictDoNothing();
  const tagRows = await db.select({ id: tags.id, name: tags.name }).from(tags).where(and(eq(tags.organisationId, orgId), inArray(tags.name, [...SEED_TAGS])));
  const tagged: (typeof taggings.$inferInsert)[] = [];
  people.forEach((p, i) => {
    const pick = i % 7 === 0 ? 'Investor' : i % 11 === 3 ? 'NRI' : i % 9 === 5 ? 'Weekend visitor' : null;
    const t = pick ? tagRows.find((r) => r.name === pick) : undefined;
    if (t) tagged.push({ organisationId: orgId, tagId: t.id, entityType: 'contact', entityId: p.id });
  });
  if (tagged.length) await db.insert(taggings).values(tagged).onConflictDoNothing();

  const [{ n }] = (await db.execute(sql`select count(*)::int as n from message_templates where organisation_id = ${orgId}`)) as unknown as [{ n: number }];
  return { templates: tpl.length, templatesTotal: n, consents: granted.length, withdrawn: withdrawn.length, optOuts: optOuts.length, tagged: tagged.length };
}
