'use server';
// Settings > Integrations actions: connect (mock), disconnect, rotate secret, Meta form mapping,
// historical pull and replay of failed webhook events.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { inboundEvents, integrationAccounts, syncLogs } from '@/db/schema';
import { metaAdapter, type MetaFormMapping } from '@/integrations/ads';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { configOf, ensureAccount, getAccount, liveMode, newSecret, type LeadAccountConfig } from './accounts';
import { processEvent, recordEvent } from './ingest';
import { PROVIDER_BY_KEY, isProviderKey, type ProviderKey } from './providers';

const providerInput = z.object({ provider: z.string().refine(isProviderKey, 'Unknown provider') });

/** Env keys a provider needs before it can go live. */
const LIVE_KEYS: Partial<Record<ProviderKey, string[]>> = {
  meta: ['META_APP_SECRET', 'META_PAGE_TOKEN', 'META_USER_TOKEN', 'META_VERIFY_TOKEN'],
  google: ['GOOGLE_LEAD_FORM_KEY'],
  ctwa: ['META_APP_SECRET'],
  email: ['INBOUND_EMAIL_KEY'],
};

export const connectProvider = action(
  { module: 'integrations', perm: 'edit', input: providerInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    const provider = input.provider as ProviderKey;
    const p = PROVIDER_BY_KEY[provider];
    const live = liveMode() && (LIVE_KEYS[provider] ?? []).every((k) => !!process.env[k]);
    const existing = await getAccount(tx, provider);
    let acc: typeof existing | undefined = existing;
    if (!acc) {
      const config: LeadAccountConfig = { secret: newSecret(), ...(provider === 'meta' ? { verifyToken: newSecret(), formMappings: {} } : {}) };
      [acc] = await tx
        .insert(integrationAccounts)
        .values({ organisationId: session.orgId, domain: p.domain, provider, name: p.name, status: 'connected', isLive: live, config: config as Record<string, unknown>, connectedAt: new Date(), createdBy: session.userId })
        .returning();
    } else {
      [acc] = await tx.update(integrationAccounts).set({ status: 'connected', isLive: live, error: null, connectedAt: new Date(), updatedBy: session.userId }).where(eq(integrationAccounts.id, acc.id)).returning();
    }
    setAudit({ entityId: acc!.id, summary: `Connected ${p.name} (${live ? 'live' : 'mock'})` });
    return { id: acc!.id, live };
  },
);

export const disconnectProvider = action(
  { module: 'integrations', perm: 'edit', input: providerInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    const provider = input.provider as ProviderKey;
    const acc = await getAccount(tx, provider);
    if (!acc) throw new ActionError('Not connected');
    await tx.update(integrationAccounts).set({ status: 'disconnected', updatedBy: session.userId }).where(eq(integrationAccounts.id, acc.id));
    setAudit({ entityId: acc.id, summary: `Disconnected ${PROVIDER_BY_KEY[provider].name}. Webhooks now answer 403.` });
    return { id: acc.id };
  },
);

export const rotateSecret = action(
  { module: 'integrations', perm: 'edit', input: providerInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    const provider = input.provider as ProviderKey;
    const acc = await ensureAccount(tx, session.orgId, provider);
    if (!acc) throw new ActionError('Connect the integration first');
    const config = { ...configOf(acc), secret: newSecret() };
    await tx.update(integrationAccounts).set({ config: config as Record<string, unknown>, updatedBy: session.userId }).where(eq(integrationAccounts.id, acc.id));
    setAudit({ entityId: acc.id, summary: `Rotated the webhook secret for ${PROVIDER_BY_KEY[provider].name}` });
    return { id: acc.id };
  },
);

const mappingInput = z.object({
  formId: z.string().min(1).max(100),
  pageId: z.string().min(1).max(100),
  formName: z.string().min(1).max(200),
  enabled: z.boolean(),
  campaignId: z.uuid().nullable().optional(),
  sourceKey: z.string().min(2).max(60),
  subSource: z.string().max(200).nullable().optional(),
  projectId: z.uuid().nullable().optional(),
  intent: z.enum(['buy', 'rent', 'lease', 'invest']).nullable().optional(),
  fields: z.record(z.string(), z.enum(['name', 'first_name', 'last_name', 'phone', 'email', 'message', 'locality', 'budget', 'bhk', 'ignore'])),
  utm: z.object({ utmSource: z.string().max(100).optional(), utmMedium: z.string().max(100).optional(), utmCampaign: z.string().max(100).optional() }).optional(),
});

export const saveMetaMapping = action(
  { module: 'integrations', perm: 'edit', input: mappingInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    const acc = await ensureAccount(tx, session.orgId, 'meta');
    if (!acc) throw new ActionError('Connect Meta Lead Ads first');
    const c = configOf(acc);
    const formMappings: Record<string, MetaFormMapping> = { ...(c.formMappings ?? {}), [input.formId]: input as MetaFormMapping };
    await tx.update(integrationAccounts).set({ config: { ...c, formMappings } as Record<string, unknown>, updatedBy: session.userId }).where(eq(integrationAccounts.id, acc.id));
    setAudit({ entityId: acc.id, summary: `Saved Meta form mapping for ${input.formName}` });
    return { formId: input.formId };
  },
);

const pullInput = z.object({ formId: z.string().min(1).max(100), sinceDays: z.number().int().min(1).max(90).default(30) });

const startPull = action(
  { module: 'integrations', perm: 'import', input: pullInput, audit: { action: 'import', entityType: 'sync_logs' } },
  async ({ tx, session, input, setAudit }) => {
    const acc = await ensureAccount(tx, session.orgId, 'meta');
    if (!acc) throw new ActionError('Connect Meta Lead Ads first');
    const [log] = await tx.insert(syncLogs).values({ organisationId: session.orgId, integrationAccountId: acc.id, kind: 'meta_historical_pull', status: 'running', createdBy: session.userId }).returning({ id: syncLogs.id });
    setAudit({ entityId: log!.id, summary: `Started Meta historical pull for form ${input.formId}` });
    return { logId: log!.id, accountId: acc.id };
  },
);

/** Pull leads created on a form in the last N days. Already-seen lead ids are skipped (idempotent). */
export async function pullMetaHistorical(raw: z.input<typeof pullInput>): Promise<ActionResult<{ fetched: number; created: number; duplicates: number; failed: number }>> {
  const started = await startPull(raw);
  if (!started.ok) return started;
  const input = pullInput.parse(raw);
  const session = await requireSession();
  const orgId = session.orgId;
  let fetched = 0, created = 0, duplicates = 0, failed = 0;
  let error: string | null = null;
  try {
    const since = new Date(Date.now() - input.sinceDays * 86400_000).toISOString();
    const leadsFound = await metaAdapter().listFormLeads(input.formId, since);
    fetched = leadsFound.length;
    for (const l of leadsFound) {
      const rec = await recordEvent({ orgId, provider: 'meta', eventType: 'historical', idempotencyKey: `leadgen:${l.id}`, payload: { kind: 'meta', change: { leadgen_id: l.id, form_id: l.form_id, mock_lead: l } } });
      if (rec.duplicate) {
        duplicates++;
        continue;
      }
      const r = await processEvent(orgId, rec.id);
      if (r.status === 'processed') created++;
      else if (r.status === 'failed') failed++;
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  await withOrg({ orgId, userId: session.userId }, async (tx) => {
    await tx.update(syncLogs).set({ status: error ? 'failed' : 'succeeded', records: created, error, finishedAt: new Date() }).where(eq(syncLogs.id, started.data.logId));
    await tx.update(integrationAccounts).set({ lastSyncAt: new Date() }).where(eq(integrationAccounts.id, started.data.accountId));
  });
  if (error) return { ok: false, error: `Pull failed: ${error}` };
  return { ok: true, data: { fetched, created, duplicates, failed } };
}

const replayInput = z.object({ eventId: z.uuid() });

const resetForReplay = action(
  { module: 'integrations', perm: 'edit', input: replayInput, audit: { action: 'update', entityType: 'inbound_events' } },
  async ({ tx, input, setAudit }) => {
    const [ev] = await tx
      .update(inboundEvents)
      .set({ status: 'received', processedAt: null, error: null })
      .where(eq(inboundEvents.id, input.eventId))
      .returning({ id: inboundEvents.id, status: inboundEvents.status });
    if (!ev) throw new ActionError('Event not found');
    setAudit({ entityId: ev.id, summary: 'Replayed a webhook event' });
    return { id: ev.id };
  },
);

/** Re-run a failed or ignored event through the pipeline (for example after fixing a Meta field mapping). */
export async function replayEvent(raw: z.input<typeof replayInput>): Promise<ActionResult<{ status: string; leadCode?: string; error?: string }>> {
  const session = await requireSession();
  const current = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    tx.select({ status: inboundEvents.status }).from(inboundEvents).where(eq(inboundEvents.id, raw.eventId)).limit(1),
  );
  if (!current[0]) return { ok: false, error: 'Event not found' };
  if (!['failed', 'ignored'].includes(current[0].status)) return { ok: false, error: 'Only failed or ignored events can be replayed' };
  const reset = await resetForReplay(raw);
  if (!reset.ok) return reset;
  const r = await processEvent(session.orgId, raw.eventId);
  if (r.status === 'processed') return { ok: true, data: { status: r.status, leadCode: r.leadCode } };
  return { ok: true, data: { status: r.status, error: r.status === 'failed' ? r.error : r.status === 'ignored' ? r.reason : undefined } };
}
