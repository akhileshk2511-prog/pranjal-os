// The real WhatsApp path against a local stand-in for Meta: connecting a number, sending, the signed webhook, files,
// reactions, quotes, opt-outs, new leads, template approval, the bot and the public API. LIVE_MODE is on here, but
// META_GRAPH_URL points at this file's own server, so nothing leaves the machine. Fake numbers +91 90000 4XXXX only.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import postgres from 'postgres';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import type { BotAnswer } from '@/modules/whatsapp/bot-logic';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
const enqueued: { name: string; payload: Record<string, unknown> }[] = [];
const llm: { answer: BotAnswer | Error; prompts: string[] } = { answer: { action: 'reply', text: 'ok' }, prompts: [] };
const afterWork: Promise<unknown>[] = [];

vi.mock('@/lib/auth', () => ({
  requireSession: async () => current.session!,
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.1', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void afterWork.push(Promise.resolve().then(fn)) }));
vi.mock('@/lib/realtime/server', async (orig) => ({ ...(await orig<object>()), publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}) }));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));
vi.mock('@/lib/jobs', () => ({
  enqueue: vi.fn(async (name: string, payload: Record<string, unknown>) => {
    enqueued.push({ name, payload });
    return 'job';
  }),
}));
vi.mock('@/integrations/llm', async (orig) => ({
  ...(await orig<object>()),
  llmMode: () => 'live',
  json: async (req: { prompt: string }) => {
    llm.prompts.push(req.prompt);
    if (llm.answer instanceof Error) throw llm.answer;
    return { data: llm.answer, provider: 'mock', model: 'test', tokensIn: 1, tokensOut: 1, latencyMs: 1, promptVersion: 'test' };
  },
}));

const TOKEN = 'test-token';
const SECRET = 'test-app-secret';
const PHONE_ID = '100200300400';
const WABA_ID = '900800700600';

interface Call {
  method: string;
  path: string;
  auth: string;
  body: Record<string, unknown>;
}

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('WhatsApp in live mode against a stand-in for Meta', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  const stamp = Number(String(Date.now()).slice(-3));
  const phone = (n: number): string => `+91900004${String(stamp).padStart(3, '0')}${n}`;
  const calls: Call[] = [];
  let server: Server;
  let base = '';
  let failNext: { status: number; error: Record<string, unknown> } | null = null;
  let mediaFile = Buffer.from('');
  let mediaMime = 'image/jpeg';
  let metaTemplates: { id: string; name: string; language: string; status: string; rejected_reason?: string }[] = [];
  let sent = 0;
  let orgId = '';
  let director = '';
  let savedAccounts: Record<string, unknown>[] = [];
  let savedTemplates: { id: string; approval: string; provider_template_id: string | null }[] = [];
  const env = { ...process.env };
  const waIds = [`IN.${stamp}00112233`];

  const body = async (req: IncomingMessage): Promise<string> => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  };
  const sends = (): Call[] => calls.filter((c) => c.method === 'POST' && c.path === `${PHONE_ID}/messages` && c.body.status !== 'read');

  function answer(c: Call): unknown {
    const [path] = c.path.split('?');
    if (path === PHONE_ID) return { id: PHONE_ID, display_phone_number: '+91 90000 40000', verified_name: 'Test Realty', quality_rating: 'GREEN', whatsapp_business_manager_messaging_limit: 'TIER_250' };
    if (path === `${WABA_ID}/phone_numbers`) return { data: [{ id: PHONE_ID, display_phone_number: '+91 90000 40000' }] };
    if (path === 'app') return { id: 'app1' };
    if (path === 'debug_token') return c.auth === `Bearer app1|${SECRET}` ? { data: { app_id: 'app1' } } : null;
    if (path === `${WABA_ID}/subscribed_apps`) return c.method === 'POST' ? { success: true } : { data: [{}] };
    if (path === `${PHONE_ID}/register`) return { success: true };
    if (path === `${PHONE_ID}/media`) return { id: 'uploaded1' };
    if (path === `${PHONE_ID}/messages`) return { messages: [{ id: `wamid.live.${stamp}.${++sent}` }] };
    if (path === 'media1') return { url: `${base}/file`, mime_type: mediaMime, file_size: mediaFile.length };
    if (path === `${WABA_ID}/message_templates`) return c.method === 'POST' ? { id: 'tpl_new', status: 'PENDING' } : { data: metaTemplates };
    return undefined;
  }

  function session(role: RoleKey, userId: string): Session {
    return {
      sessionId: 'test', userId, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${role}`, email: `${role}@example.com`,
      avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  }

  /** Push a signed webhook and wait for what it started. */
  async function push(value: Record<string, unknown>, o: { secret?: string; field?: string } = {}): Promise<Response> {
    const { POST } = await import('@/app/api/webhooks/whatsapp/route');
    const { signHub } = await import('@/integrations/whatsapp/cloud');
    const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: WABA_ID, changes: [{ field: o.field ?? 'messages', value }] }] });
    const res = await POST(new Request('http://localhost/api/webhooks/whatsapp', { method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'x-hub-signature-256': signHub(o.secret ?? SECRET, raw) } }));
    await Promise.all(afterWork.splice(0));
    return res;
  }
  let inboundNo = 0;
  async function customer(from: string, message: Record<string, unknown>, extra: { name?: string; phoneNumberId?: string; userId?: string } = {}): Promise<string> {
    const id = `wamid.in.${stamp}.${++inboundNo}`;
    const wa = from.replace(/\D/g, '');
    const who = extra.userId ? { user_id: extra.userId } : { wa_id: wa };
    const res = await push({
      metadata: { phone_number_id: extra.phoneNumberId ?? PHONE_ID },
      contacts: [{ ...who, profile: { name: extra.name ?? 'Live Test' } }],
      messages: [{ id, ...(extra.userId ? { from_user_id: extra.userId } : { from: wa }), timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
    });
    expect(res.status).toBe(200);
    return id;
  }
  const text = (t: string) => ({ type: 'text', text: { body: t } });
  const conv = async (address: string) => (await owner`select * from conversations where channel_address = ${address} or external_thread_id = ${address}`)[0]!;
  const thread = (conversationId: string) => owner`select * from messages where conversation_id = ${conversationId} order by created_at, id`;
  const byWamid = async (wamid: string) => (await owner`select * from messages where provider_message_id = ${wamid}`)[0]!;

  beforeAll(async () => {
    server = createServer((req, res) => {
      void (async () => {
        if (req.url === '/file') {
          res.writeHead(200, { 'content-type': mediaMime });
          return res.end(mediaFile);
        }
        const raw = await body(req);
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = raw ? { form: raw.slice(0, 2000) } : {};
        }
        const c: Call = { method: req.method!, path: req.url!.replace(/^\/v[\d.]+\//, ''), auth: req.headers.authorization ?? '', body: parsed };
        calls.push(c);
        const out = c.auth.includes(TOKEN) || c.auth.includes('|') ? answer(c) : null;
        const failure = failNext && c.path.endsWith('/messages') && c.body.status !== 'read' ? failNext : out === null ? { status: 400, error: { message: 'bad token', code: 190 } } : null;
        if (failure) failNext = null;
        res.writeHead(failure?.status ?? (out === undefined ? 404 : 200), { 'content-type': 'application/json' });
        res.end(JSON.stringify(failure ? { error: failure.error } : (out ?? { error: { message: `no such path ${c.path}` } })));
      })();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    Object.assign(process.env, { LIVE_MODE: 'true', META_GRAPH_URL: base, STORAGE_DIR: `storage/wa-test-${stamp}` });
    for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'META_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_WABA_ID']) delete process.env[k];

    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const [u] = await owner`select u.id from users u join roles r on r.id = u.role_id where u.organisation_id = ${orgId} and r.key = 'director' and u.deleted_at is null limit 1`;
    director = u!.id as string;
    savedAccounts = await owner`select * from integration_accounts where organisation_id = ${orgId} and domain = 'whatsapp' and provider = 'meta_cloud'`;
    await owner`delete from integration_accounts where organisation_id = ${orgId} and domain = 'whatsapp' and provider = 'meta_cloud'`;
    savedTemplates = await owner`select id, approval, provider_template_id from message_templates where organisation_id = ${orgId} and channel = 'whatsapp'`;
    current.session = session('director', director);
  });

  beforeEach(() => {
    calls.length = 0;
    enqueued.length = 0;
    failNext = null;
    llm.prompts.length = 0;
  });

  afterAll(async () => {
    const like = `+91900004${String(stamp).padStart(3, '0')}%`;
    const convs = (await owner`select id from conversations where channel_address like ${like} or external_thread_id = any(${waIds})`).map((r) => r.id as string);
    const people = (await owner`select id from contacts where phone_normalized like ${like.slice(3)}`).map((r) => r.id as string);
    const leads = people.length ? (await owner`select id from leads where contact_id = any(${people}::uuid[])`).map((r) => r.id as string) : [];
    if (convs.length) {
      await owner`delete from activities where ref_table = 'messages' and ref_id in (select id from messages where conversation_id = any(${convs}::uuid[]))`;
      await owner`delete from conversations where id = any(${convs}::uuid[])`;
    }
    for (const t of ['activities', 'utm_touches', 'lead_enquiries', 'assignment_log', 'stage_history', 'lead_scores', 'tasks']) {
      if (leads.length) await owner.unsafe(`delete from ${t} where lead_id = any($1::uuid[])`, [leads]);
    }
    if (leads.length) await owner`delete from leads where id = any(${leads}::uuid[])`;
    if (people.length) await owner`update contacts set deleted_at = now() where id = any(${people}::uuid[])`;
    await owner`delete from suppression_list where value like ${like}`;
    await owner`delete from api_keys where name = ${`wa-test-${stamp}`}`;
    await owner`delete from message_templates where name = ${`wa_live_${stamp}`}`;
    for (const t of savedTemplates) await owner`update message_templates set approval = ${t.approval}, provider_template_id = ${t.provider_template_id} where id = ${t.id}`;
    await owner`delete from integration_accounts where organisation_id = ${orgId} and domain = 'whatsapp' and provider = 'meta_cloud'`;
    for (const a of savedAccounts) await owner`insert into integration_accounts ${owner(a)}`;
    await owner.end();
    server.close();
    await rm(join(process.cwd(), `storage/wa-test-${stamp}`), { recursive: true, force: true });
    process.env = env;
  });

  it('refuses to send while no number is connected', async () => {
    const { withOrg } = await import('@/db/client');
    const { whatsappSender } = await import('@/modules/whatsapp/connection');
    await expect(withOrg({ orgId }, whatsappSender)).rejects.toThrow(/not connected/);
  });

  it('connects a number only when every check passes, and keeps the token encrypted', async () => {
    const { connectWhatsApp, checkWhatsApp } = await import('@/modules/whatsapp/actions');
    const good = { phoneNumberId: PHONE_ID, wabaId: WABA_ID, token: TOKEN, appSecret: SECRET, pin: '123456' };
    expect(await connectWhatsApp({ ...good, token: 'wrong' })).toMatchObject({ ok: false, error: expect.stringMatching(/expired or is not valid/) });
    expect(await connectWhatsApp({ ...good, appSecret: 'wrong' })).toMatchObject({ ok: false, error: expect.stringMatching(/app secret is not from the same/) });
    expect((await owner`select 1 from integration_accounts where provider = 'meta_cloud' and organisation_id = ${orgId}`).length).toBe(0);

    calls.length = 0;
    expect(await connectWhatsApp(good)).toMatchObject({ ok: true, data: { displayPhone: '+91 90000 40000' } });
    expect(calls.some((c) => c.method === 'POST' && c.path === `${WABA_ID}/subscribed_apps`)).toBe(true);
    expect(calls.find((c) => c.path === `${PHONE_ID}/register`)?.body).toMatchObject({ pin: '123456' });
    const [a] = await owner`select status, config, credentials_encrypted from integration_accounts where provider = 'meta_cloud' and organisation_id = ${orgId}`;
    expect(a!.status).toBe('connected');
    expect(JSON.stringify(a)).not.toContain(TOKEN);
    expect(JSON.stringify(a)).not.toContain(SECRET);
    expect(await checkWhatsApp({})).toMatchObject({ ok: true, data: { ok: true } });
  });

  it('answers the webhook handshake with our verify token only', async () => {
    const { GET } = await import('@/app/api/webhooks/whatsapp/route');
    const { webhookVerifyToken } = await import('@/modules/whatsapp/connection');
    const ask = (t: string) => GET(new Request(`http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=4242`));
    const ok = await ask(webhookVerifyToken(orgId));
    expect([ok.status, await ok.text()]).toEqual([200, '4242']);
    expect((await ask('nope')).status).toBe(403);
  });

  it('rejects a badly signed webhook and ignores another number on the same app', async () => {
    expect((await push({ messages: [] }, { secret: 'forged' })).status).toBe(401);
    await customer(phone(0), text('Meant for someone else'), { phoneNumberId: '555555555' });
    expect(await conv(phone(0))).toBeUndefined();
  });

  it('makes a lead for a new sender, then carries text, quotes, buttons, reactions and receipts both ways', async () => {
    const p = phone(1);
    const first = await customer(p, text('Hi, looking for a flat'), { name: 'Asha Live' });
    const c = await conv(p);
    expect(c.lead_id).not.toBeNull();
    const [lead] = await owner`select s.key from leads l join lead_sources s on s.id = l.source_id where l.id = ${c.lead_id}`;
    expect(lead!.key).toBe('whatsapp');

    const { sendMessage, reactMessage, markConversationRead } = await import('@/modules/messaging/actions');
    const q = await byWamid(first);
    const reply = await sendMessage({ kind: 'text', conversationId: c.id, body: 'Rent or buy?', replyToId: q.id });
    expect(reply).toMatchObject({ ok: true, data: { status: 'sent', replyTo: { from: 'customer' } } });
    expect(sends()[0]!.body).toMatchObject({ to: p.slice(1), type: 'text', text: { body: 'Rent or buy?' }, context: { message_id: first } });

    calls.length = 0;
    const buttons = await sendMessage({ kind: 'interactive', conversationId: c.id, body: 'Which one?', buttons: ['Rent', 'Buy'] });
    expect(buttons.ok).toBe(true);
    expect(sends()[0]!.body).toMatchObject({ type: 'interactive', interactive: { type: 'button', action: { buttons: [{ reply: { title: 'Rent' } }, { reply: { title: 'Buy' } }] } } });
    const menu = await sendMessage({ kind: 'interactive', conversationId: c.id, body: 'Area?', list: { button: 'Choose', rows: [{ title: 'Andheri West' }, { title: 'Oshiwara' }] } });
    expect(menu.ok).toBe(true);
    expect(sends()[1]!.body).toMatchObject({ interactive: { type: 'list', action: { button: 'Choose' } } });
    expect((await sendMessage({ kind: 'interactive', conversationId: c.id, body: 'Too many', buttons: ['1', '2', '3', '4'] })).ok).toBe(false);

    const wamid = buttons.ok ? ((await owner`select provider_message_id from messages where id = ${buttons.data.id}`)[0]!.provider_message_id as string) : '';
    const tapped = await customer(p, { type: 'interactive', interactive: { button_reply: { id: 'b1', title: 'Rent' } }, context: { id: wamid } });
    const tap = await byWamid(tapped);
    expect(tap.body).toBe('Rent');
    expect(buttons.ok && tap.reply_to_id === buttons.data.id).toBe(true);

    await customer(p, { type: 'reaction', reaction: { message_id: wamid, emoji: '👍' } });
    expect((await byWamid(wamid)).reactions).toEqual({ customer: '👍' });
    calls.length = 0;
    expect((await reactMessage({ messageId: tap.id, emoji: '🙏' })).ok).toBe(true);
    expect(sends()[0]!.body).toMatchObject({ type: 'reaction', reaction: { message_id: tapped, emoji: '🙏' } });
    expect((await reactMessage({ messageId: tap.id, emoji: null })).ok).toBe(true);
    expect((await byWamid(tapped)).reactions.us).toBeFalsy();

    await push({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: wamid, status: 'read', timestamp: String(Math.floor(Date.now() / 1000)) }] });
    expect((await byWamid(wamid)).status).toBe('read');

    calls.length = 0;
    await markConversationRead({ id: c.id });
    await Promise.all(afterWork.splice(0));
    expect(calls.some((x) => x.body.status === 'read' && x.body.message_id === tapped)).toBe(true);
  });

  it('shows a Meta refusal in plain words and keeps no half-sent message', async () => {
    const { sendMessage } = await import('@/modules/messaging/actions');
    const c = await conv(phone(1));
    failNext = { status: 400, error: { message: 'Re-engagement message', code: 131047 } };
    const before = (await thread(c.id)).length;
    expect(await sendMessage({ kind: 'text', conversationId: c.id, body: 'Are you there?' })).toMatchObject({ ok: false, error: expect.stringMatching(/24 hour window is closed/) });
    expect((await thread(c.id)).length).toBe(before);
  });

  it('stores files customers send and uploads ours in a format WhatsApp takes', async () => {
    const { fetchInboundMedia } = await import('@/modules/whatsapp/media');
    const { storage } = await import('@/integrations/storage');
    const p = phone(1);
    mediaFile = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).jpeg().toBuffer();
    const id = await customer(p, { type: 'image', image: { id: 'media1', mime_type: 'image/jpeg', caption: 'Our hall' } });
    const job = enqueued.find((e) => e.name === 'whatsapp.media')!;
    expect(await fetchInboundMedia(job.payload as { orgId: string; messageId: string })).toBe('stored');
    const m = await byWamid(id);
    expect(m.body).toBe('Our hall');
    const key = m.media[0].mediaId as string;
    expect(key).toMatch(/\.jpg$/);
    expect((await storage().get('private-docs', key))!.body.length).toBe(mediaFile.length);

    // A page dressed up as a file must never be stored as something a browser opens.
    mediaMime = 'text/html';
    mediaFile = Buffer.from('<script>1</script>');
    const bad = await customer(p, { type: 'document', document: { id: 'media1', mime_type: 'text/html', filename: 'x.html' } });
    await fetchInboundMedia({ orgId, messageId: (await byWamid(bad)).id });
    expect((await byWamid(bad)).media[0].mediaId).toMatch(/\.bin$/);
    mediaMime = 'image/jpeg';

    const { toWhatsAppFile } = await import('@/modules/whatsapp/media');
    const webp = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).webp().toBuffer();
    expect(await toWhatsAppFile(webp, 'image/webp', 'plan.webp')).toMatchObject({ kind: 'image', mime: 'image/jpeg', filename: 'plan.jpg' });
  });

  it('talks to people who hide their number by their WhatsApp id', async () => {
    await customer('', text('Hello from a hidden number'), { userId: waIds[0], name: 'Hidden' });
    const c = await conv(waIds[0]!);
    expect(c.lead_id).toBeNull();
    const { sendMessage } = await import('@/modules/messaging/actions');
    expect((await sendMessage({ kind: 'text', conversationId: c.id, body: 'Hello' })).ok).toBe(true);
    expect(sends()[0]!.body).toMatchObject({ recipient: waIds[0] });
    expect(sends()[0]!.body.to).toBeUndefined();
  });

  it('submits templates to Meta and follows its answer', async () => {
    const [t] = await owner`insert into message_templates (organisation_id, channel, name, language, category, body, approval, variables)
      values (${orgId}, 'whatsapp', ${`wa_live_${stamp}`}, 'en', 'utility', 'Hi {{first_name}}, your visit is confirmed. See you soon.', 'draft', ${owner.json([{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }])}) returning id`;
    const { submitTemplate, checkTemplateApprovals } = await import('@/modules/templates/actions');
    const others = await owner`select name, language, approval from message_templates where organisation_id = ${orgId} and channel = 'whatsapp' and deleted_at is null and approval <> 'draft'`;
    metaTemplates = others.map((o, i) => ({ id: `tpl_${stamp}_${i}`, name: o.name as string, language: o.language as string, status: String(o.approval).toUpperCase() }));
    expect((await submitTemplate({ id: t!.id })).ok).toBe(true);
    const created = calls.find((c) => c.method === 'POST' && c.path === `${WABA_ID}/message_templates`)!;
    expect(created.body).toMatchObject({ category: 'UTILITY', components: [{ type: 'BODY', text: expect.stringContaining('{{1}}') }] });
    const state = async () => (await owner`select approval, rejection_reason from message_templates where id = ${t!.id}`)[0]!;
    expect((await state()).approval).toBe('pending');
    await push({ event: 'REJECTED', message_template_id: 'tpl_new', reason: 'INVALID_FORMAT' }, { field: 'message_template_status_update' });
    expect(await state()).toMatchObject({ approval: 'rejected', rejection_reason: expect.stringMatching(/format/) });
    metaTemplates.push({ id: 'tpl_new', name: `wa_live_${stamp}`, language: 'en', status: 'APPROVED' });
    expect((await checkTemplateApprovals({})).ok).toBe(true);
    expect((await state()).approval).toBe('approved');
  });

  it('the public API sends with the same rules and reports delivery', async () => {
    const { generateApiKey } = await import('@/modules/api-keys/service');
    const k = generateApiKey();
    await owner`insert into api_keys (organisation_id, name, prefix, key_hash, scopes) values (${orgId}, ${`wa-test-${stamp}`}, ${k.prefix}, ${k.hash}, ${['whatsapp:send', 'whatsapp:read']})`;
    const { POST } = await import('@/app/api/v1/whatsapp/messages/route');
    const { GET } = await import('@/app/api/v1/whatsapp/messages/[id]/route');
    const templates = await import('@/app/api/v1/whatsapp/templates/route');
    const headers = { authorization: `Bearer ${k.key}`, 'content-type': 'application/json' };
    const post = (b: unknown, h: Record<string, string> = headers) => POST(new Request('http://localhost/api/v1/whatsapp/messages', { method: 'POST', headers: h, body: JSON.stringify(b) }));

    expect((await post({ type: 'text', to: phone(1), text: 'x' }, {})).status).toBe(401);
    expect((await post({ type: 'text', to: phone(8), text: 'nobody has this number' })).status).toBe(422);
    const ok = await post({ type: 'text', to: phone(1), text: 'From our booking tool' });
    expect(ok.status).toBe(201);
    const view = (await ok.json()) as { id: string; status: string; simulated: boolean };
    expect(view).toMatchObject({ status: 'sent', simulated: false });
    expect(sends().at(-1)!.body).toMatchObject({ text: { body: 'From our booking tool' } });
    const got = await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ id: view.id }) });
    expect(await got.json()).toMatchObject({ id: view.id, status: 'sent' });
    expect((await GET(new Request('http://localhost/x', { headers }), { params: Promise.resolve({ id: 'nope' }) })).status).toBe(404);

    const list = (await (await templates.GET(new Request('http://localhost/x', { headers }))).json()) as { items: { name: string; variables: string[] }[] };
    expect(list.items.find((t) => t.name === `wa_live_${stamp}`)?.variables).toEqual(['first_name']);
    const tpl = await post({ type: 'template', to: phone(1), template: { name: `wa_live_${stamp}`, variables: { first_name: 'Asha' } } });
    expect(tpl.status).toBe(201);
    expect(sends().at(-1)!.body).toMatchObject({ template: { name: `wa_live_${stamp}`, components: [{ parameters: [{ text: 'Asha' }] }] } });

    await owner`update conversations set last_inbound_at = now() - interval '25 hours' where channel_address = ${phone(1)}`;
    const closed = await post({ type: 'interactive', to: phone(1), body: 'Still looking?', buttons: ['Yes', 'No'] });
    expect(closed.status).toBe(409);
  });

  describe('the bot', () => {
    const botJob = () => enqueued.filter((e) => e.name === 'whatsapp.bot').at(-1)?.payload as { orgId: string; conversationId: string; messageId: string };
    const turnOn = async (maxReplies = 2) => {
      const { saveWhatsAppBehaviour } = await import('@/modules/whatsapp/actions');
      expect((await saveWhatsAppBehaviour({ autoLead: false, bot: { enabled: true, instructions: 'Open 10 to 7.', maxReplies } })).ok).toBe(true);
    };

    it('is off by default', async () => {
      await customer(phone(2), text('Hello?'));
      expect(botJob()).toBeUndefined();
    });

    it('answers once per message, says it is automated, then hands over at its limit', async () => {
      await turnOn();
      const { runBot } = await import('@/modules/whatsapp/bot');
      const p = phone(2);
      llm.answer = { action: 'reply', text: 'We are open 10 to 7. Rent or buy?' };
      await customer(p, text('When are you open?'));
      const job = botJob();
      expect(await runBot(job)).toBe('replied');
      expect(llm.prompts[0]).toContain('When are you open?');
      const out = String((sends().at(-1)!.body.text as { body: string }).body);
      expect(out).toMatch(/automated assistant/);
      expect(out).toContain('We are open 10 to 7');

      await customer(p, text('Rent'));
      const stale = botJob();
      await customer(p, text('In Andheri'));
      expect(await runBot(stale)).toBe('skipped');
      expect(await runBot(botJob())).toBe('replied');
      expect(String((sends().at(-1)!.body.text as { body: string }).body)).not.toMatch(/automated assistant/);

      await customer(p, text('And parking?'));
      expect(await runBot(botJob())).toBe('handed_over');
      const c = await conv(p);
      expect(c.bot_paused_at).not.toBeNull();
      expect((await thread(c.id)).some((m) => m.is_internal_note && /reply limit/.test(m.body))).toBe(true);
      await customer(p, text('Hello?'));
      expect(await runBot(botJob())).toBe('skipped');
    });

    it('never sends made-up links, stays out once a person replies, and says nothing when the AI fails', async () => {
      const { runBot } = await import('@/modules/whatsapp/bot');
      const { sendMessage, setBotPaused } = await import('@/modules/messaging/actions');
      const p = phone(3);
      llm.answer = { action: 'reply', text: 'See https://example.com/flat' };
      await customer(p, text('Any flats?'));
      expect(await runBot(botJob())).toBe('handed_over');
      expect(JSON.stringify(sends())).not.toContain('example.com');

      const c = await conv(p);
      expect((await setBotPaused({ id: c.id, paused: false })).ok).toBe(true);
      llm.answer = new Error('the AI is down');
      await customer(p, text('Hello?'));
      calls.length = 0;
      expect(await runBot(botJob())).toBe('handed_over');
      expect(sends()).toHaveLength(0);

      await setBotPaused({ id: c.id, paused: false });
      llm.answer = { action: 'reply', text: 'Hello' };
      await sendMessage({ kind: 'text', conversationId: c.id, body: 'Hi, this is Ravi' });
      await customer(p, text('Hi Ravi'));
      expect(await runBot(botJob())).toBe('skipped');
    });
  });

  it('STOP opts the person out everywhere and keeps the bot away', async () => {
    const p = phone(1);
    enqueued.length = 0;
    await customer(p, text('STOP'));
    const c = await conv(p);
    expect(c.bot_paused_at).not.toBeNull();
    expect(enqueued.some((e) => e.name === 'whatsapp.bot')).toBe(false);
    const { withOrg } = await import('@/db/client');
    const { eligibilityOf, loadFacts } = await import('@/modules/outbound/facts');
    const facts = await withOrg({ orgId }, (tx) => loadFacts(tx, 'whatsapp', [c.contact_id]));
    expect(eligibilityOf('whatsapp', 'marketing', facts.get(c.contact_id)).ok).toBe(false);
  });

  it('forgets the credentials on disconnect and stops accepting its webhooks', async () => {
    const { disconnectWhatsApp } = await import('@/modules/whatsapp/actions');
    expect((await disconnectWhatsApp({})).ok).toBe(true);
    const [a] = await owner`select status, credentials_encrypted from integration_accounts where provider = 'meta_cloud' and organisation_id = ${orgId}`;
    expect(a).toMatchObject({ status: 'disconnected', credentials_encrypted: null });
    // 403 with no secret left at all, 401 when a click-to-WhatsApp secret exists and does not match.
    expect([401, 403]).toContain((await push({ messages: [] })).status);
  });
});
