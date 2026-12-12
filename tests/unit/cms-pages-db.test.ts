// M12 lane C against the seeded database as app_user (RLS on): create, autosave, publish, versions,
// rollback, scheduled publish with a fake clock, moving a live page leaves a redirect, redirect loops are
// refused, and role isolation (agents cannot edit pages; content editors can). Cleans up after itself.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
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

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('page builder in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  const stamp = Date.now().toString(36);
  const path = `/lp/vitest-${stamp}`;
  const moved = `/lp/vitest-moved-${stamp}`;
  let pageId = '';

  const as = (key: string, role: RoleKey) => {
    current.session = {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`,
      email: `${key}@example.com`, avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  };
  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['content', 'asha']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
  });

  afterAll(async () => {
    if (pageId) {
      await owner`delete from page_versions where page_id = ${pageId}`;
      await owner`delete from pages where id = ${pageId}`;
    }
    await owner`delete from redirects where organisation_id = ${orgId} and (from_path like ${`%vitest%${stamp}%`} or to_path like ${`%vitest%${stamp}%`})`;
    await owner.end();
  });

  it('agents cannot create pages', async () => {
    const A = await import('@/modules/cms/pages/actions');
    as('asha', 'agent');
    const r = await A.createPage({ title: 'Nope', path: '/lp/nope', template: 'blank' });
    expect(r.ok).toBe(false);
  });

  it('content editor creates, saves, publishes, and rolls back', async () => {
    const A = await import('@/modules/cms/pages/actions');
    const Q = await import('@/modules/cms/pages/queries');
    const { withOrg } = await import('@/db/client');
    as('content', 'content_editor');

    pageId = ok(await A.createPage({ title: 'Vitest page', path, template: 'landing' })).id;
    const dupe = await A.createPage({ title: 'Clash', path, template: 'blank' });
    expect(dupe.ok).toBe(false);

    const v1Blocks = [{ id: 'h1', type: 'hero' as const, props: { heading: 'Version one heading' } }];
    const saved = ok(await A.saveDraft({ id: pageId, title: 'Vitest page', blocks: v1Blocks, seo: { title: 'V1' } }));
    expect(saved.blocks[0]!.props.align).toBe('left'); // defaults filled on save

    const p1 = ok(await A.publishPage({ id: pageId, note: 'first' }));
    expect(p1.version).toBe(1);
    expect(expired).toContain(`cms-page:${path}`);

    ok(await A.saveDraft({ id: pageId, title: 'Vitest page', blocks: [{ id: 'h1', type: 'hero', props: { heading: 'Version two heading' } }], seo: { title: 'V2' } }));
    let row = (await withOrg({ orgId }, (tx) => Q.listPages(tx))).find((p) => p.id === pageId)!;
    expect(row.isLive).toBe(true);
    expect(row.hasChanges).toBe(true);

    expect(ok(await A.publishPage({ id: pageId })).version).toBe(2);
    row = (await withOrg({ orgId }, (tx) => Q.listPages(tx))).find((p) => p.id === pageId)!;
    expect(row.hasChanges).toBe(false);

    const edit = (await withOrg({ orgId }, (tx) => Q.getPageForEdit(tx, pageId)))!;
    const v1 = edit.versions.find((v) => v.version === 1)!;
    const rb = ok(await A.rollbackPage({ id: pageId, versionId: v1.id }));
    expect(rb.version).toBe(3);
    const [live] = await owner`select v.blocks, v.note from pages p join page_versions v on v.id = p.published_version_id where p.id = ${pageId}`;
    expect((live!.blocks as { props: { heading: string } }[])[0]!.props.heading).toBe('Version one heading');
    expect(live!.note).toBe('Rolled back to version 1');
    const [draft] = await owner`select draft_blocks from pages where id = ${pageId}`;
    expect((draft!.draft_blocks as { props: { heading: string } }[])[0]!.props.heading).toBe('Version one heading');
    const audits = await owner`select count(*)::int as n from audit_logs where entity_id = ${pageId}`;
    expect(audits[0]!.n).toBeGreaterThanOrEqual(4);
  });

  it('scheduled publish runs on the tick once its time has come', async () => {
    const A = await import('@/modules/cms/pages/actions');
    const P = await import('@/modules/cms/pages/publish');
    as('content', 'content_editor');
    const soon = await A.schedulePage({ id: pageId, at: new Date(Date.now() + 5_000) });
    expect(soon.ok).toBe(false);
    ok(await A.saveDraft({ id: pageId, title: 'Vitest page', blocks: [{ id: 'h1', type: 'hero', props: { heading: 'Scheduled heading' } }], seo: {} }));
    const at = new Date(Date.now() + 10 * 60_000);
    ok(await A.schedulePage({ id: pageId, at }));

    const early = await P.publishDuePages(new Date(at.getTime() - 60_000));
    expect(early.published.find((p) => p.pageId === pageId)).toBeUndefined();
    const due = await P.publishDuePages(new Date(at.getTime() + 1_000));
    const mine = due.published.find((p) => p.pageId === pageId);
    expect(mine?.version).toBe(4);
    expect(due.tags).toContain(`cms-page:${path}`);
    const [p] = await owner`select status, scheduled_at from pages where id = ${pageId}`;
    expect(p!.status).toBe('published');
    expect(p!.scheduled_at).toBeNull();
  });

  it('moving a live page leaves a 301, and redirect loops are refused', async () => {
    const A = await import('@/modules/cms/pages/actions');
    const R = await import('@/modules/cms/redirects/actions');
    as('content', 'content_editor');
    const r = ok(await A.changePath({ id: pageId, path: moved }));
    expect(r.redirected).toBe(true);
    const [rd] = await owner`select to_path, status_code, is_auto from redirects where organisation_id = ${orgId} and from_path = ${path} and deleted_at is null`;
    expect(rd).toMatchObject({ to_path: moved, status_code: 301, is_auto: true });

    const loop = await R.saveRedirect({ fromPath: moved, toPath: path });
    expect(loop.ok).toBe(false);
    if (!loop.ok) expect(loop.error).toMatch(/loop/);
  });
});
