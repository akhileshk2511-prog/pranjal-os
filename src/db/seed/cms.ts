// M12 lane C seed: website forms, two builder pages (one live with two versions, one draft) and two
// redirects. Copy is placeholder text for the content team to replace; it makes no claims about the firm.
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { forms, pages, pageVersions, redirects } = schema;

const CONSENT = 'I agree that the team may contact me about this request by call, WhatsApp, SMS or email, and process my details for that purpose.';

export const SEED_FORMS = [
  {
    key: 'contact',
    name: 'Contact us',
    fields: [
      { name: 'name', label: 'Your name', type: 'text', required: true, mapTo: 'name' },
      { name: 'phone', label: 'Mobile number', type: 'phone', required: true, mapTo: 'phone' },
      { name: 'email', label: 'Email', type: 'email', required: false, mapTo: 'email' },
      { name: 'looking_for', label: 'Looking to', type: 'select', required: false, mapTo: 'intent', options: ['Rent', 'Buy', 'Sell', 'Let out'] },
      { name: 'message', label: 'Message', type: 'textarea', required: false, mapTo: 'message' },
    ],
    successMessage: 'Thank you. Our team will call you shortly.',
  },
  {
    key: 'site_visit',
    name: 'Book a site visit',
    fields: [
      { name: 'name', label: 'Your name', type: 'text', required: true, mapTo: 'name' },
      { name: 'phone', label: 'Mobile number', type: 'phone', required: true, mapTo: 'phone' },
      { name: 'preferred_date', label: 'Preferred day', type: 'date', required: false, mapTo: 'none' },
      { name: 'bhk', label: 'Size', type: 'select', required: false, mapTo: 'none', options: ['1 BHK', '2 BHK', '3 BHK', '4 BHK or more'] },
    ],
    successMessage: 'Thank you. We will confirm the visit time on WhatsApp.',
  },
] as const;

const b = (id: string, type: string, props: Record<string, unknown>) => ({ id, type, props });

const V1 = [
  b('seedhero1', 'hero', { eyebrow: 'Lokhandwala, Andheri West', heading: 'Flats for rent in Lokhandwala', subheading: 'Placeholder intro: replace with a short line about what renters get from this page.', ctaLabel: 'See all rentals', ctaHref: '/rent', secondaryLabel: '', secondaryHref: '', imageUrl: '', imageAlt: '', align: 'left', tone: 'brand' }),
  b('seedgrid1', 'listing_grid', { heading: 'Latest rentals', source: 'rent', limit: 6, viewAllHref: '/rent' }),
  b('seedform1', 'form', { formKey: 'contact', heading: 'Tell us what you need', intro: 'Share your budget and move-in date and an agent will call you.' }),
];
const V2 = [
  V1[0]!,
  V1[1]!,
  b('seedfaq1', 'faq', { heading: 'Questions renters ask', items: [{ q: 'Placeholder question: what documents do I need to rent?', a: 'Placeholder answer for the content team to replace.' }] }),
  V1[2]!,
];

export async function seedCms(db: SeedDb, core: CoreSeedResult): Promise<{ forms: number; pages: number; redirects: number }> {
  const orgId = core.orgId;
  const by = core.userIds.content ?? null;
  await db.insert(forms).values(
    SEED_FORMS.map((f) => ({ organisationId: orgId, key: f.key, name: f.name, fields: f.fields.map((x) => ({ ...x, options: 'options' in x ? [...x.options] : undefined })), consentText: CONSENT, successMessage: f.successMessage, routing: {}, createdBy: by, updatedBy: by })),
  );

  const now = Date.now();
  const [live] = await db
    .insert(pages)
    .values({ organisationId: orgId, kind: 'landing', slug: '/lp/rent-in-lokhandwala', title: 'Rent in Lokhandwala', status: 'published', draftBlocks: V2, seo: { title: 'Flats for rent in Lokhandwala', description: 'Placeholder description for the Lokhandwala rentals landing page.' }, createdBy: by, updatedBy: by })
    .returning({ id: pages.id });
  const versions = await db
    .insert(pageVersions)
    .values([
      { organisationId: orgId, pageId: live!.id, version: 1, blocks: V1, seo: { title: 'Flats for rent in Lokhandwala' }, note: 'First version', createdBy: by, createdAt: new Date(now - 6 * 86_400_000) },
      { organisationId: orgId, pageId: live!.id, version: 2, blocks: V2, seo: { title: 'Flats for rent in Lokhandwala', description: 'Placeholder description for the Lokhandwala rentals landing page.' }, note: 'Added questions', createdBy: by, createdAt: new Date(now - 2 * 86_400_000) },
    ])
    .returning({ id: pageVersions.id, version: pageVersions.version });
  const v2 = versions.find((v) => v.version === 2)!;
  await db.update(pages).set({ publishedVersionId: v2.id, publishedAt: new Date(now - 2 * 86_400_000) }).where(eq(pages.id, live!.id));

  await db.insert(pages).values({
    organisationId: orgId,
    kind: 'landing',
    slug: '/lp/site-visit-weekend',
    title: 'Site visit weekend (draft)',
    status: 'draft',
    draftBlocks: [
      b('seedhero2', 'hero', { eyebrow: '', heading: 'Book a weekend site visit', subheading: 'Placeholder: describe the projects open for visits.', ctaLabel: 'Book a visit', ctaHref: '#form-site_visit', secondaryLabel: '', secondaryHref: '', imageUrl: '', imageAlt: '', align: 'center', tone: 'light' }),
      b('seedgrid2', 'listing_grid', { heading: 'New projects', source: 'projects', limit: 3, viewAllHref: '/new-projects' }),
      b('seedform2', 'form', { formKey: 'site_visit', heading: 'Pick a day', intro: '' }),
    ],
    seo: { title: 'Book a weekend site visit' },
    createdBy: by,
    updatedBy: by,
  });

  await db.insert(redirects).values([
    { organisationId: orgId, fromPath: '/rentals', toPath: '/rent', statusCode: 301, createdBy: by },
    { organisationId: orgId, fromPath: '/lokhandwala-rentals', toPath: '/lp/rent-in-lokhandwala', statusCode: 301, createdBy: by },
  ]);
  return { forms: SEED_FORMS.length, pages: 2, redirects: 2 };
}
