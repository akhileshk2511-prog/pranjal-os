// Area guide and building content reads for the CMS editor.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { imageUrl } from '@/modules/site/search-queries';
import type { AreaSection } from './schema';

type Row = Record<string, unknown>;
type Variants = Record<string, { key: string; width: number; format: string }> | null;
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

export interface AreaRow {
  microMarketId: string;
  name: string;
  slug: string;
  parentName: string | null;
  guideId: string | null;
  status: 'draft' | 'scheduled' | 'published' | 'archived' | null;
  lastReviewedAt: string | null;
  updatedAt: string | null;
  sections: number;
  faqs: number;
}

export async function listAreas(session: Session, q?: string): Promise<AreaRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select mm.id, mm.name, mm.slug, pm.name as parent_name, g.id as guide_id, g.status, g.last_reviewed_at, g.updated_at,
        coalesce(jsonb_array_length(g.sections), 0) as n_sections, coalesce(jsonb_array_length(g.faqs), 0) as n_faqs
      from micro_markets mm
      left join micro_markets pm on pm.id = mm.parent_id
      left join area_guides g on g.micro_market_id = mm.id and g.locale = 'en' and g.deleted_at is null
      where mm.deleted_at is null
        ${q ? sql`and mm.name ilike ${'%' + q + '%'}` : sql``}
      order by (g.id is null), coalesce(pm.name, mm.name), mm.parent_id nulls first, mm.name`)) as unknown as Row[];
    return rows.map((r) => ({
      microMarketId: r.id as string, name: r.name as string, slug: r.slug as string, parentName: (r.parent_name as string | null) ?? null,
      guideId: (r.guide_id as string | null) ?? null, status: (r.status as AreaRow['status']) ?? null,
      lastReviewedAt: iso(r.last_reviewed_at), updatedAt: iso(r.updated_at), sections: Number(r.n_sections), faqs: Number(r.n_faqs),
    }));
  });
}

export interface AreaEdit {
  microMarketId: string;
  name: string;
  slug: string;
  guideId: string | null;
  title: string;
  intro: string;
  sections: AreaSection[];
  faqs: { q: string; a: string }[];
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  heroMediaId: string | null;
  heroUrl: string | null;
  lastReviewedAt: string | null;
  seo: { title?: string; description?: string };
}

export async function getAreaForEdit(session: Session, microMarketId: string): Promise<AreaEdit | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = (await tx.execute(sql`
      select mm.id, mm.name, mm.slug, g.id as guide_id, g.title, g.intro, g.sections, g.faqs, g.status, g.hero_media_id, g.last_reviewed_at, g.seo,
        m.bucket, m.storage_key, m.variants
      from micro_markets mm
      left join area_guides g on g.micro_market_id = mm.id and g.locale = 'en' and g.deleted_at is null
      left join media m on m.id = g.hero_media_id
      where mm.id = ${microMarketId} and mm.deleted_at is null limit 1`)) as unknown as Row[];
    if (!r) return null;
    const sections = ((r.sections as Partial<AreaSection>[] | null) ?? []).map((s, i) => ({
      key: s.key ?? `section-${i + 1}`,
      heading: s.heading ?? '',
      paragraphs: Array.isArray(s.paragraphs) ? s.paragraphs : [],
      bullets: Array.isArray(s.bullets) ? s.bullets : [],
      toVerify: Boolean(s.toVerify),
    }));
    return {
      microMarketId: r.id as string, name: r.name as string, slug: r.slug as string, guideId: (r.guide_id as string | null) ?? null,
      title: (r.title as string | null) ?? `${r.name as string}: area guide`, intro: (r.intro as string | null) ?? '',
      sections, faqs: (r.faqs as { q: string; a: string }[] | null) ?? [], status: (r.status as AreaEdit['status'] | null) ?? 'draft',
      heroMediaId: (r.hero_media_id as string | null) ?? null,
      heroUrl: r.storage_key ? imageUrl(r.bucket as string, r.storage_key as string, r.variants as Variants, 480) : null,
      lastReviewedAt: iso(r.last_reviewed_at), seo: (r.seo as AreaEdit['seo'] | null) ?? {},
    };
  });
}

export interface BuildingRow {
  id: string;
  name: string;
  slug: string;
  localityName: string;
  isPublished: boolean;
  hasDescription: boolean;
  listings: number;
}

export async function listBuildingsForContent(session: Session, q?: string): Promise<BuildingRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select b.id, b.name, b.slug, mm.name as locality, b.is_published, coalesce(b.description, '') <> '' as has_desc,
        (select count(*)::int from listings l where l.building_id = b.id and l.is_published and l.deleted_at is null) as n
      from buildings b join micro_markets mm on mm.id = b.micro_market_id
      where b.deleted_at is null ${q ? sql`and b.name ilike ${'%' + q + '%'}` : sql``}
      order by b.is_published desc, n desc, b.name limit 300`)) as unknown as Row[];
    return rows.map((r) => ({
      id: r.id as string, name: r.name as string, slug: r.slug as string, localityName: r.locality as string,
      isPublished: Boolean(r.is_published), hasDescription: Boolean(r.has_desc), listings: r.n as number,
    }));
  });
}

export interface BuildingEdit {
  id: string;
  name: string;
  slug: string;
  localityName: string;
  isPublished: boolean;
  description: string;
  seo: { title?: string; description?: string };
}

export async function getBuildingForEdit(session: Session, id: string): Promise<BuildingEdit | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [r] = (await tx.execute(sql`
      select b.id, b.name, b.slug, mm.name as locality, b.is_published, b.description, b.seo
      from buildings b join micro_markets mm on mm.id = b.micro_market_id
      where b.id = ${id} and b.deleted_at is null`)) as unknown as Row[];
    if (!r) return null;
    return {
      id: r.id as string, name: r.name as string, slug: r.slug as string, localityName: r.locality as string,
      isPublished: Boolean(r.is_published), description: (r.description as string | null) ?? '', seo: (r.seo as BuildingEdit['seo'] | null) ?? {},
    };
  });
}
