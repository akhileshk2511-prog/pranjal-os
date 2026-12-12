// M12 lane D seed: 8 placeholder blog posts and guides, their categories, a "Blog covers" media folder with
// placeholder cover images, and an area guide hero. Every post opens by saying it is sample copy, so nothing
// here can be mistaken for Pranjal's own claims. Copy is general Mumbai renting and buying practice.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { docFromText, docToText, readingMinutes } from '@/modules/cms/blog/doc';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;

const SAMPLE = 'Sample post for the demo. Pranjal Properties will review or replace this text before the site goes live.';

interface SeedPost {
  kind: 'blog' | 'guide';
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  status: 'published' | 'scheduled' | 'draft';
  daysAgo: number;
  cover: string;
  related?: 'rent' | 'resale';
  areas?: string[];
  body: string;
  faqs?: { q: string; a: string }[];
}

const POSTS: SeedPost[] = [
  {
    kind: 'blog', slug: 'before-you-pay-a-token-for-a-rental', title: 'Before you pay a token for a rental flat', category: 'Renting', status: 'published', daysAgo: 21,
    excerpt: 'A short checklist to run through before any money changes hands on a rental in Mumbai.', cover: 'placeholder-01-living.webp', related: 'rent', areas: ['andheri-west', 'lokhandwala'],
    body: `## Check who you are paying
Ask to see the owner's ID and a recent electricity bill or society maintenance receipt in the same name. If someone else is collecting money for the owner, ask for the owner's written authority.

## Put the token in writing
A token should come with a short receipt that names the flat, the rent, the deposit, the move-in date and what happens to the token if either side backs out.
- Pay by bank transfer or cheque, not cash
- Keep screenshots of the chat where the terms were agreed
- Ask whether the society needs a no-objection letter for tenants

## Read the draft agreement early
Ask for the draft leave and licence agreement before the visit to the registration office, so there is time to question any clause.`,
    faqs: [{ q: 'Is a token refundable?', a: 'It depends on what you both agree in writing. Make sure the receipt says what happens to the token if the deal does not go ahead.' }],
  },
  {
    kind: 'blog', slug: 'what-to-check-on-a-resale-flat-visit', title: 'What to check on a resale flat visit', category: 'Buying', status: 'published', daysAgo: 14,
    excerpt: 'Light, water, lifts, parking and paperwork: what to look at in the 30 minutes you spend inside a resale flat.', cover: 'placeholder-13-kitchen.webp', related: 'resale', areas: ['andheri-west', 'four-bungalows'],
    body: `## Visit at the time you will use the flat
Morning light, evening traffic noise and water pressure all change through the day. If you can, visit twice at different times.

## Look past the furniture
- Damp patches near windows and bathrooms
- Cracks over door frames
- Age of the wiring and the main board
- Whether the windows close properly before the monsoon

## Ask about the building
Ask how old the lifts are, whether there is a repair fund, and when the building last had a structural audit. A good society secretary will answer these quickly.

## Paperwork comes next
A good visit is only the first step. The title, society share certificate and occupation certificate are what make the flat safe to buy.`,
  },
  {
    kind: 'blog', slug: 'first-week-in-a-new-rented-flat', title: 'Your first week in a new rented flat', category: 'Renting', status: 'published', daysAgo: 9,
    excerpt: 'Meter readings, keys, photos and the society register: small things that save arguments at move-out.', cover: 'placeholder-05-bedroom_1.webp', areas: ['oshiwara', 'versova'],
    body: `## Day one
Take dated photos of every room, note the electricity and gas meter readings, and count the keys you were given. Send all of it to the owner on the same day.

## Register with the society
Most societies keep a tenant register and may ask for a copy of the agreement and police verification. Finish this in the first week.

## Set up the bills
- Move the electricity bill reminders to your phone
- Ask who pays society maintenance under your agreement
- Save the plumber and electrician numbers the society uses`,
  },
  {
    kind: 'blog', slug: 'how-new-metro-lines-change-a-home-search', title: 'How new metro lines change a home search', category: 'Market notes', status: 'scheduled', daysAgo: -3,
    excerpt: 'Why the walk to the station matters more than the distance on a map.', cover: 'placeholder-25-view.webp', areas: ['andheri-west', 'dn-nagar', 'goregaon-west'],
    body: `## Measure the walk, not the map
A station that is 800 metres away in a straight line can be a 15 minute walk once you add crossings and footbridges. Walk it once before you decide.

## Think about the last mile
Auto availability at night, shared rickshaw routes and covered walkways change how useful a station is in the monsoon.

## Construction years are different from finished years
Roads near stations under construction can be slower for a while. Ask neighbours how long works have been going on.`,
  },
  {
    kind: 'blog', slug: 'questions-to-ask-a-housing-society', title: 'Questions to ask a housing society before you buy', category: 'Buying', status: 'draft', daysAgo: 2,
    excerpt: 'Repair funds, transfer charges and redevelopment plans: what the society secretary can tell you.', cover: 'placeholder-29-building.webp',
    body: `## Money
Ask about the monthly maintenance, the sinking fund, any pending special levy and the transfer charges the society collects on a sale.

## Plans
Ask whether redevelopment has been discussed at a general body meeting, and whether any repairs are planned for the next two years.

## Rules
Pets, tenants, parking allotment and renovation hours vary from one society to the next.`,
  },
  {
    kind: 'blog', slug: 'renting-with-a-pet-in-mumbai', title: 'Renting with a pet in Mumbai', category: 'Renting', status: 'published', daysAgo: 30,
    excerpt: 'How to talk to owners and societies about pets, and what to put in the agreement.', cover: 'placeholder-09-bedroom_2.webp',
    body: `## Tell the owner early
Mention your pet at the first call. It saves both of you a wasted visit.

## Put it in the agreement
A single line that names the pet and any extra cleaning terms at move-out avoids arguments later.

## Know the society rules
Ask about lift use, common areas and any registration the society asks pet owners to complete.`,
  },
  {
    kind: 'guide', slug: 'token-amount-safety', title: 'Token amount safety', category: 'Tenants and buyers', status: 'published', daysAgo: 18,
    excerpt: 'How to pay a token on a rental or a purchase without putting your money at risk.', cover: 'placeholder-03-living.webp',
    body: `## What a token is for
A token shows you are serious and asks the other side to stop showing the property for a short time. It is not a deposit and should be small.

## Steps
- Confirm the owner's identity and ownership papers
- Agree the key terms in writing before paying
- Pay by bank transfer to the owner's own account
- Get a signed receipt that says when the token is refunded or adjusted

## When things go wrong
If the deal falls through, the written receipt is what you rely on. Without it, recovering a token is hard.`,
    faqs: [
      { q: 'How much token is usual?', a: 'There is no fixed amount. Keep it small compared to the deposit or price, and only pay once the key terms are written down.' },
      { q: 'Is this legal advice?', a: 'No. This guide explains good practice in general terms. For a dispute, speak to a lawyer.' },
    ],
  },
  {
    kind: 'guide', slug: 'maharera-explained', title: 'MahaRERA explained for home buyers', category: 'Tenants and buyers', status: 'published', daysAgo: 12,
    excerpt: 'What a MahaRERA registration number tells you about a new project, and where to check it.', cover: 'placeholder-33-amenity.webp',
    body: `## What MahaRERA is
MahaRERA is the real estate regulator for Maharashtra. Most new residential projects must be registered with it before they are advertised or sold.

## Check the number yourself
Every project advertisement should show its registration number. Search for it on the MahaRERA website and compare the project name, promoter and address with what you were told.

## What to look at on the project page
- The approved plans and the carpet area of your flat type
- The proposed completion date
- Any complaints filed against the project

## Agents register too
Real estate agents who deal in registered projects also register with MahaRERA. Ask your agent for their number.`,
    faqs: [{ q: 'Is a resale flat covered by MahaRERA?', a: 'Resale flats in completed buildings usually are not. Your checks there are the title, society papers and occupation certificate.' }],
  },
];

async function loadManifest(): Promise<Map<string, { width: number; height: number; blurDataUrl?: string; label: string }>> {
  try {
    const raw = await readFile(join(process.cwd(), 'public/seed/photos/manifest.json'), 'utf8');
    const list = JSON.parse(raw) as { file: string; width: number; height: number; blurDataUrl?: string; label: string }[];
    return new Map(list.map((p) => [p.file, p]));
  } catch {
    return new Map();
  }
}

export async function seedBlog(db: SeedDb, core: CoreSeedResult): Promise<{ posts: number; categories: number; covers: number }> {
  const org = core.orgId;
  const author = core.userIds.content ?? core.userIds.meghna ?? null;
  const manifest = await loadManifest();

  // Media: a "Blog covers" folder with placeholder covers served from /public/seed/photos.
  const [folder] = await db.insert(schema.mediaFolders).values({ organisationId: org, name: 'Blog covers', createdBy: author }).returning({ id: schema.mediaFolders.id });
  await db.insert(schema.mediaFolders).values({ organisationId: org, name: 'Area guides', createdBy: author });
  const coverFiles = [...new Set(POSTS.map((p) => p.cover))];
  const coverRows = await db
    .insert(schema.media)
    .values(
      coverFiles.map((file, i) => {
        const m = manifest.get(file);
        return {
          organisationId: org, folderId: folder!.id, kind: 'image' as const, bucket: 'seed', storageKey: `seed/photos/${file}#blog-${i}`, isPublic: true,
          originalName: file, mime: 'image/webp', sizeBytes: 18_000, width: m?.width ?? 1600, height: m?.height ?? 1067, blurDataUrl: m?.blurDataUrl ?? null,
          // Every other cover is left without alt text so the "missing alt" filter has something to show.
          alt: i % 2 === 0 ? `${m?.label ?? 'Home interior'} (placeholder photo)` : null,
          caption: m?.label ?? null, tags: ['library', 'placeholder'], createdBy: author,
        };
      }),
    )
    .returning({ id: schema.media.id, key: schema.media.storageKey });
  const coverId = new Map(coverRows.map((r) => [r.key.split('/').pop()!.split('#')[0]!, r.id]));

  // Categories.
  const catNames = [...new Set(POSTS.map((p) => `${p.kind}|${p.category}`))];
  const cats = await db
    .insert(schema.categories)
    .values(catNames.map((k) => {
      const [kind, name] = k.split('|') as ['blog' | 'guide', string];
      return { organisationId: org, kind, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), createdBy: author };
    }))
    .returning({ id: schema.categories.id, kind: schema.categories.kind, name: schema.categories.name });
  const catId = new Map(cats.map((c) => [`${c.kind}|${c.name}`, c.id]));

  // Related listings: live rentals and resales from the PMS seed.
  const pick = async (types: string[]) =>
    (await db.select({ id: schema.listings.id }).from(schema.listings)
      .where(and(eq(schema.listings.organisationId, org), eq(schema.listings.isPublished, true), inArray(schema.listings.listingType, types as never[]), sql`${schema.listings.status} = 'available'`, sql`${schema.listings.deletedAt} is null`))
      .orderBy(schema.listings.code).limit(3)).map((r) => r.id);
  const rent = await pick(['rent']);
  const resale = await pick(['resale']);

  const now = Date.now();
  const rows = POSTS.map((p) => {
    const body = docFromText(`${SAMPLE}\n\n${p.body}`);
    const text = docToText(body);
    const at = new Date(now - p.daysAgo * 86_400_000);
    return {
      organisationId: org, kind: p.kind, slug: p.slug, title: p.title, excerpt: p.excerpt, body: body as unknown as Record<string, unknown>, bodyText: text,
      readingMinutes: readingMinutes(text), coverMediaId: coverId.get(p.cover) ?? null, authorUserId: author, categoryId: catId.get(`${p.kind}|${p.category}`) ?? null,
      status: p.status, publishedAt: p.status === 'published' ? at : null, scheduledAt: p.status === 'scheduled' ? at : null,
      relatedListingIds: p.related === 'rent' ? rent : p.related === 'resale' ? resale : [],
      relatedMicroMarketIds: (p.areas ?? []).map((s) => core.marketIds[s]).filter((x): x is string => Boolean(x)),
      faqs: p.faqs ?? [], seo: {}, createdBy: author, updatedBy: author,
      createdAt: new Date(Math.min(at.getTime(), now) - 86_400_000),
    };
  });
  await db.insert(schema.posts).values(rows);
  return { posts: rows.length, categories: cats.length, covers: coverRows.length };
}
