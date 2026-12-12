// M12 lane D against the seeded database as app_user (RLS on): blog posts from draft to live, slug clashes,
// fair-housing block, scheduling with a fake clock, permissions, the public read, area guide publishing,
// building text, and the media library (folders, alt text, AI caption suggestions, archive guard).
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null; orgId: string } = { session: null, orgId: '' };
const expired: string[] = [];
vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.9', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: (t: string) => void expired.push(t), revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));
vi.mock('@/modules/site/org', () => ({ siteOrgId: async () => current.orgId }));
vi.mock('@/modules/site/search-queries', async (orig) => ({
  ...(await orig<typeof import('@/modules/site/search-queries')>()),
  tagAllListingReads: () => {},
  listingCardByCode: async (code: string) => ({ code, href: `/x/${code}`, title: code }),
}));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('CMS content in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const users: Record<string, string> = {};
  const postIds: string[] = [];
  const folderIds: string[] = [];
  let areaMm = '';
  let areaBefore: Record<string, unknown> | null = null;
  let building: { id: string; description: string | null; seo: unknown } | null = null;
  let coverBefore: { id: string; alt: string | null; tags: string[] } | null = null;

  const as = (key: string, role: RoleKey) => {
    current.session = {
      sessionId: 'test', userId: users[key]!, orgId: current.orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  };
  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };
  const body = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const LONG = 'A sample paragraph about renting a flat in Mumbai, with enough words to count as a real post body for the test.';

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    current.orgId = org.id as string;
    for (const k of ['content', 'meghna', 'asha']) {
      const [u] = await owner`select id from users where organisation_id = ${current.orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    const [mm] = await owner`select id from micro_markets where organisation_id = ${current.orgId} and slug = 'oshiwara'`;
    areaMm = mm!.id as string;
    const [g] = await owner`select * from area_guides where micro_market_id = ${areaMm} and deleted_at is null`;
    areaBefore = (g as Record<string, unknown> | undefined) ?? null;
    const [b] = await owner`select id, description, seo from buildings where organisation_id = ${current.orgId} and is_published and deleted_at is null order by slug limit 1`;
    building = b as typeof building;
  });

  afterAll(async () => {
    if (postIds.length) {
      await owner`delete from audit_logs where entity_id = any(${postIds}::uuid[])`.catch(() => {});
      await owner`delete from posts where id = any(${postIds}::uuid[])`;
    }
    await owner`delete from categories where organisation_id = ${current.orgId} and slug = 'vitest-category'`;
    await owner`update media set folder_id = null where folder_id = any(${folderIds}::uuid[])`;
    if (folderIds.length) await owner`delete from media_folders where id = any(${folderIds}::uuid[])`;
    if (areaBefore) {
      await owner`update area_guides set title = ${areaBefore.title as string}, intro = ${areaBefore.intro as string | null}, sections = ${owner.json(areaBefore.sections as never)},
        faqs = ${owner.json(areaBefore.faqs as never)}, status = ${areaBefore.status as string}, last_reviewed_at = ${areaBefore.last_reviewed_at as Date | null},
        seo = ${areaBefore.seo ? owner.json(areaBefore.seo as never) : null} where id = ${areaBefore.id as string}`;
    } else {
      await owner`delete from area_guides where micro_market_id = ${areaMm}`;
    }
    if (building) await owner`update buildings set description = ${building.description}, seo = ${building.seo ? owner.json(building.seo as never) : null} where id = ${building.id}`;
    if (coverBefore) await owner`update media set ai_caption = null, ai_tags = '{}', alt = ${coverBefore.alt}, tags = ${coverBefore.tags} where id = ${coverBefore.id}`;
    await owner.end();
  });

  it('seeds 8 placeholder posts that say they are samples', async () => {
    const rows = await owner`select status, body_text from posts where organisation_id = ${current.orgId} and deleted_at is null and slug in
      ('before-you-pay-a-token-for-a-rental','what-to-check-on-a-resale-flat-visit','first-week-in-a-new-rented-flat','how-new-metro-lines-change-a-home-search',
       'questions-to-ask-a-housing-society','renting-with-a-pet-in-mumbai','token-amount-safety','maharera-explained')`;
    expect(rows).toHaveLength(8);
    for (const r of rows) expect(r.body_text as string).toMatch(/^Sample post for the demo/);
    expect(rows.filter((r) => r.status === 'published')).toHaveLength(6);
  });

  it('content editor writes a draft, publishes it, and the public read returns it with related listings', async () => {
    const A = await import('@/modules/cms/blog/actions');
    const Q = await import('@/modules/cms/blog/queries');
    as('content', 'content_editor');
    const cat = ok(await A.createCategory({ kind: 'blog', name: 'Vitest category' }));
    const [listing] = await owner`select id, code from listings where organisation_id = ${current.orgId} and is_published and status = 'available' and deleted_at is null limit 1`;
    const saved = ok(await A.savePost({
      kind: 'blog', title: 'Vitest post about renting', slug: 'vitest-post-about-renting', excerpt: 'Short summary.', body: body(LONG),
      categoryId: cat.id, relatedListingIds: [listing!.id as string], faqs: [{ q: 'Is this a test?', a: 'Yes, it is a test.' }],
    }));
    postIds.push(saved.id);
    expect(saved.created).toBe(true);
    expect(await Q.publicPost('blog', 'vitest-post-about-renting')).toBeNull();

    expired.length = 0;
    const pub = ok(await A.publishPost({ id: saved.id, mode: 'now' }));
    expect(pub.status).toBe('published');
    expect(expired).toEqual(expect.arrayContaining(['posts', 'post:vitest-post-about-renting', 'sitemap:posts']));

    const live = await Q.publicPost('blog', 'vitest-post-about-renting');
    expect(live?.title).toBe('Vitest post about renting');
    expect(live?.categoryName).toBe('Vitest category');
    expect(live?.related.map((r) => r.code)).toEqual([listing!.code]);
    expect(live?.readingMinutes).toBe(1);
    expect((await Q.publicPosts('blog', 'vitest-category')).map((p) => p.slug)).toEqual(['vitest-post-about-renting']);

    const [row] = await owner`select body_text, author_user_id from posts where id = ${saved.id}`;
    expect(row!.body_text).toBe(LONG);
    expect(row!.author_user_id).toBe(users.content);
  });

  it('refuses a duplicate slug, discriminatory copy and an empty post', async () => {
    const A = await import('@/modules/cms/blog/actions');
    as('content', 'content_editor');
    const dup = await A.savePost({ kind: 'blog', title: 'Another title', slug: 'vitest-post-about-renting', body: body(LONG) });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toMatch(/slug/);

    const bad = ok(await A.savePost({ kind: 'blog', title: 'Vitest flats', slug: 'vitest-flats', body: body(`${LONG} Vegetarians only please.`) }));
    postIds.push(bad.id);
    const r = await A.publishPost({ id: bad.id, mode: 'now' });
    expect(r.ok).toBe(false);

    const empty = ok(await A.savePost({ kind: 'guide', title: 'Vitest empty guide', slug: 'vitest-empty-guide', body: { type: 'doc' } }));
    postIds.push(empty.id);
    const e = await A.publishPost({ id: empty.id, mode: 'now' });
    expect(e.ok).toBe(false);
  });

  it('schedules a post, refuses past times, and the tick publishes it with a fake clock', async () => {
    const A = await import('@/modules/cms/blog/actions');
    const Q = await import('@/modules/cms/blog/queries');
    const { publishDuePosts } = await import('@/modules/cms/blog/jobs');
    as('meghna', 'director');
    const s = ok(await A.savePost({ kind: 'guide', title: 'Vitest scheduled guide', slug: 'vitest-scheduled-guide', body: body(LONG) }));
    postIds.push(s.id);
    const past = await A.publishPost({ id: s.id, mode: 'schedule', at: new Date(Date.now() - 60_000).toISOString() });
    expect(past.ok).toBe(false);
    const at = new Date(Date.now() + 3 * 3600_000);
    ok(await A.publishPost({ id: s.id, mode: 'schedule', at: at.toISOString() }));
    expect(await Q.publicPost('guide', 'vitest-scheduled-guide')).toBeNull();

    expect(await publishDuePosts(new Date(at.getTime() - 60_000))).toBe(0);
    const n = await publishDuePosts(new Date(at.getTime() + 60_000));
    expect(n).toBeGreaterThanOrEqual(1);
    const [row] = await owner`select status, published_at, scheduled_at from posts where id = ${s.id}`;
    expect(row!.status).toBe('published');
    expect(new Date(row!.published_at as string).getTime()).toBe(at.getTime());
    expect(row!.scheduled_at).toBeNull();
  });

  it('agents cannot write posts or touch the media library', async () => {
    const A = await import('@/modules/cms/blog/actions');
    const M = await import('@/modules/cms/media/actions');
    as('asha', 'agent');
    const r = await A.savePost({ kind: 'blog', title: 'Agent post', slug: 'agent-post', body: body(LONG) });
    expect(r.ok).toBe(false);
    expect((await M.createFolder({ name: 'Agent folder' })).ok).toBe(false);
    expect(await A.findListingsForPost('PP')).toEqual([]);
  });

  it('area guide: save draft sections, publish with a review stamp, building text', async () => {
    const Ar = await import('@/modules/cms/areas/actions');
    const AQ = await import('@/modules/cms/areas/queries');
    as('content', 'content_editor');
    expired.length = 0;
    const r = ok(await Ar.saveAreaGuide({
      microMarketId: areaMm, title: 'Oshiwara: area guide (vitest)', intro: 'Test intro.',
      sections: [{ key: 'overview', heading: 'Overview', paragraphs: ['First.', 'Second.'], bullets: ['One'], toVerify: true }],
      faqs: [{ q: 'Is it near the metro?', a: 'Check the walk yourself.' }], reviewed: true, publish: 'publish',
    }));
    expect(r.status).toBe('published');
    expect(expired).toEqual(expect.arrayContaining(['area:oshiwara', 'areas', 'sitemap:areas']));
    const edit = await AQ.getAreaForEdit(current.session!, areaMm);
    expect(edit?.sections[0]).toEqual({ key: 'overview', heading: 'Overview', paragraphs: ['First.', 'Second.'], bullets: ['One'], toVerify: true });
    expect(edit?.lastReviewedAt).not.toBeNull();
    const list = await AQ.listAreas(current.session!, 'oshiwara');
    expect(list[0]?.status).toBe('published');

    const bad = await Ar.saveAreaGuide({ microMarketId: areaMm, title: 'Oshiwara guide', sections: [], intro: 'Bachelors not allowed in most buildings.', publish: 'publish' });
    expect(bad.ok).toBe(false);

    if (building) {
      ok(await Ar.saveBuildingContent({ id: building.id, description: 'A placeholder description for the test.', seo: { title: 'Test title' } }));
      const b = await AQ.getBuildingForEdit(current.session!, building.id);
      expect(b?.description).toBe('A placeholder description for the test.');
      expect(b?.seo.title).toBe('Test title');
    }
  });

  it('media library: folders, alt text, mock caption suggestions, and archive refuses files in use', async () => {
    const M = await import('@/modules/cms/media/actions');
    const MQ = await import('@/modules/cms/media/queries');
    as('content', 'content_editor');
    const f = ok(await M.createFolder({ name: 'Vitest folder' }));
    folderIds.push(f.id);
    expect((await M.createFolder({ name: 'vitest FOLDER' })).ok).toBe(false);

    const lib = await MQ.listLibrary(current.session!, { folder: 'all' });
    const cover = lib.items.find((i) => i.originalName?.startsWith('placeholder-') && i.tags.includes('library'));
    expect(cover).toBeTruthy();
    coverBefore = { id: cover!.id, alt: cover!.alt, tags: cover!.tags };
    ok(await M.moveMedia({ ids: [cover!.id], folderId: f.id }));
    const inFolder = await MQ.listLibrary(current.session!, { folder: f.id });
    expect(inFolder.items.map((i) => i.id)).toEqual([cover!.id]);

    const sug = ok(await M.suggestCaptions({ ids: [cover!.id] }));
    expect(sug.provider).toBe('mock');
    expect(sug.items[0]?.aiCaption).toBeTruthy();
    const [row] = await owner`select ai_caption, alt from media where id = ${cover!.id}`;
    expect(row!.ai_caption).toBe(sug.items[0]!.aiCaption);

    ok(await M.updateMediaMeta({ id: cover!.id, alt: 'Edited alt text', tags: ['library', 'placeholder', 'hero'] }));
    const [after] = await owner`select alt, tags from media where id = ${cover!.id}`;
    expect(after!.alt).toBe('Edited alt text');
    expect(after!.tags).toContain('hero');

    // The seeded cover is used by a post, so archiving it is refused.
    const arch = await M.archiveMedia({ ids: [cover!.id] });
    expect(arch.ok).toBe(false);
    ok(await M.moveMedia({ ids: [cover!.id], folderId: null }));
    const folders = await MQ.listFolders(current.session!);
    expect(folders.folders.find((x) => x.id === f.id)?.count).toBe(0);
    expect(folders.listings).toBeGreaterThan(0);
  });
});
