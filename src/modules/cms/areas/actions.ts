'use server';
// Area guide and building content writes. Publishing expires the area and sitemap cache tags so the public
// pages update on the next request.
import { and, eq, isNull } from 'drizzle-orm';
import { areaGuides, buildings, microMarkets } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { tags } from '@/lib/cache/tags';
import { fairHousingError } from '@/lib/fair-housing';
import { areaInput, buildingContentInput } from './schema';

export const saveAreaGuide = action(
  {
    module: 'cms',
    perm: 'edit',
    input: areaInput,
    audit: { action: 'update', entityType: 'area_guides' },
    tags: (_i, d: { id: string; slug: string; status: 'draft' | 'scheduled' | 'published' | 'archived' }) => [`area:${d.slug}`, tags.locality(d.slug), 'areas', tags.sitemap('areas')],
  },
  async ({ tx, session, input, setAudit }) => {
    const [mm] = await tx.select({ id: microMarkets.id, slug: microMarkets.slug, name: microMarkets.name }).from(microMarkets).where(and(eq(microMarkets.id, input.microMarketId), isNull(microMarkets.deletedAt)));
    if (!mm) throw new ActionError('Area not found');
    const [have] = await tx.select({ id: areaGuides.id, status: areaGuides.status, publishedAt: areaGuides.publishedAt }).from(areaGuides)
      .where(and(eq(areaGuides.microMarketId, mm.id), eq(areaGuides.locale, 'en'), isNull(areaGuides.deletedAt)));
    const nextStatus = input.publish === 'publish' ? 'published' : input.publish === 'unpublish' ? 'draft' : (have?.status ?? 'draft');
    if (nextStatus === 'published') {
      const text = [input.title, input.intro, ...input.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...s.bullets]), ...input.faqs.flatMap((f) => [f.q, f.a])].join('\n');
      const fh = fairHousingError(text);
      if (fh) throw new ActionError(fh);
    }
    const now = new Date();
    const values = {
      title: input.title,
      intro: input.intro || null,
      // Stored in the shape the public page reads (heading, paragraphs, bullets, toVerify).
      sections: input.sections as unknown as { key: string; heading: string; body: Record<string, unknown> }[],
      faqs: input.faqs,
      heroMediaId: input.heroMediaId ?? null,
      seo: input.seo,
      status: nextStatus,
      publishedAt: nextStatus === 'published' ? (have?.publishedAt ?? now) : (have?.publishedAt ?? null),
      ...(input.reviewed ? { lastReviewedAt: now } : {}),
      updatedBy: session.userId,
    };
    let id: string;
    if (have) {
      await tx.update(areaGuides).set(values).where(eq(areaGuides.id, have.id));
      id = have.id;
    } else {
      const [row] = await tx.insert(areaGuides).values({ ...values, organisationId: session.orgId, microMarketId: mm.id, slug: mm.slug, locale: 'en', createdBy: session.userId }).returning({ id: areaGuides.id });
      id = row!.id;
    }
    setAudit({ entityId: id, summary: `${input.publish === 'publish' ? 'Published' : input.publish === 'unpublish' ? 'Unpublished' : 'Saved'} area guide for ${mm.name}` });
    return { id, slug: mm.slug, status: nextStatus };
  },
);

export const saveBuildingContent = action(
  {
    module: 'cms',
    perm: 'edit',
    input: buildingContentInput,
    audit: { action: 'update', entityType: 'buildings' },
    tags: (_i, d: { id: string; slug: string }) => [tags.building(d.slug), 'buildings'],
  },
  async ({ tx, session, input, setAudit }) => {
    const fh = fairHousingError(input.description);
    if (fh) throw new ActionError(fh);
    const [row] = await tx
      .update(buildings)
      .set({ description: input.description || null, seo: input.seo, updatedBy: session.userId })
      .where(and(eq(buildings.id, input.id), isNull(buildings.deletedAt)))
      .returning({ id: buildings.id, slug: buildings.slug, name: buildings.name });
    if (!row) throw new ActionError('Building not found');
    setAudit({ entityId: row.id, summary: `Edited public text for ${row.name}` });
    return { id: row.id, slug: row.slug };
  },
);
