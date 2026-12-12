// Inbound lead pipeline shared by every provider webhook:
//   1. recordEvent(): append the raw event to inbound_events, idempotent on (org, provider, external id).
//   2. scheduleProcessing(): process inline right after the 200 response (fast path), with a lead.ingest job
//      as the safety net in case the process dies before it runs.
//   3. processEvent(): claim the event, normalise it, resolve source, campaign and listing, call captureLead()
//      (which dedupes, routes and publishes realtime events), then mark the event processed with the lead ref.
import 'server-only';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import { campaignChannels, inboundEndpoints, inboundEvents, leadSources, listings } from '@/db/schema';
import { metaAdapter } from '@/integrations/ads';
import { enqueue } from '@/lib/jobs';
import { captureLead } from '@/modules/leads/capture';
import type { CaptureResult } from '@/modules/leads/capture-schema';
import { configOf, ensureAccount, liveMode } from './accounts';
import { normalizeEvent, toCaptureInput, type StoredPayload } from './normalize';
import { PROVIDER_BY_KEY, type ProviderKey } from './providers';

export interface WebhookOrg {
  orgId: string;
  endpointId: string | null;
  campaignId: string | null;
}

/**
 * Org for an unauthenticated webhook. `?k=<slug>` picks an inbound endpoint (multi-org); without it the single
 * site org is used. Runs on the owner connection because the org is not known yet.
 */
export async function resolveWebhookOrg(k: string | null, fallback: () => Promise<string>): Promise<WebhookOrg | null> {
  if (k) {
    const [e] = await ownerDb()
      .select({ id: inboundEndpoints.id, orgId: inboundEndpoints.organisationId, campaignId: inboundEndpoints.campaignId, isActive: inboundEndpoints.isActive })
      .from(inboundEndpoints)
      .where(and(eq(inboundEndpoints.slug, k), isNull(inboundEndpoints.deletedAt)))
      .limit(1);
    if (!e || !e.isActive) return null;
    return { orgId: e.orgId, endpointId: e.id, campaignId: e.campaignId };
  }
  return { orgId: await fallback(), endpointId: null, campaignId: null };
}

/** Webhook secret for a provider in this org (auto-creating the mock account outside live mode). */
export async function providerSecret(orgId: string, provider: ProviderKey): Promise<{ secret: string | null; verifyToken: string | null }> {
  return withOrg({ orgId }, async (tx) => {
    const acc = await ensureAccount(tx, orgId, provider);
    if (!acc || acc.status === 'disconnected') return { secret: null, verifyToken: null };
    const c = configOf(acc);
    return { secret: c.secret ?? null, verifyToken: c.verifyToken ?? null };
  });
}

export interface RecordInput {
  orgId: string;
  provider: ProviderKey;
  eventType: string;
  idempotencyKey: string;
  payload: StoredPayload;
  endpointId?: string | null;
  isSimulated?: boolean;
}
export type RecordOutcome = { id: string; duplicate: false } | { id: string; duplicate: true; originalId: string | null };

/** Append an event. A repeat delivery is logged as a 'duplicate' row pointing at the original and never processed. */
export async function recordEvent(i: RecordInput): Promise<RecordOutcome> {
  const domain = PROVIDER_BY_KEY[i.provider].domain;
  return withOrg({ orgId: i.orgId }, async (tx) => {
    const [ins] = await tx
      .insert(inboundEvents)
      .values({
        organisationId: i.orgId,
        endpointId: i.endpointId ?? null,
        domain,
        provider: i.provider,
        eventType: i.eventType,
        idempotencyKey: i.idempotencyKey,
        payload: i.payload as unknown as Record<string, unknown>,
        isSimulated: !!i.isSimulated,
      })
      .onConflictDoNothing()
      .returning({ id: inboundEvents.id });
    if (ins) return { id: ins.id, duplicate: false };
    const [orig] = await tx
      .select({ id: inboundEvents.id })
      .from(inboundEvents)
      .where(and(eq(inboundEvents.provider, i.provider), eq(inboundEvents.idempotencyKey, i.idempotencyKey)))
      .limit(1);
    const [dup] = await tx
      .insert(inboundEvents)
      .values({
        organisationId: i.orgId,
        endpointId: i.endpointId ?? null,
        domain,
        provider: i.provider,
        eventType: i.eventType,
        idempotencyKey: null,
        payload: { duplicateOf: orig?.id ?? null, key: i.idempotencyKey },
        status: 'duplicate',
        isSimulated: !!i.isSimulated,
        processedAt: new Date(),
        resultRef: orig ? [{ table: 'inbound_events', id: orig.id }] : null,
      })
      .returning({ id: inboundEvents.id });
    return { id: dup!.id, duplicate: true, originalId: orig?.id ?? null };
  });
}

/** Process now (after the response is sent) and queue a delayed safety-net job. */
export async function scheduleProcessing(orgId: string, eventId: string, provider: ProviderKey, runAfter: (fn: () => Promise<void>) => void): Promise<void> {
  runAfter(async () => {
    await processEvent(orgId, eventId).catch((e: unknown) => console.error('[lead-sources] inline process failed', e));
  });
  await enqueue('lead.ingest', { orgId, source: provider, payload: { eventId } }, { startAfter: 15, singletonKey: `ingest:${eventId}` }).catch((e: unknown) =>
    console.error('[lead-sources] enqueue lead.ingest failed', e),
  );
}

export type ProcessOutcome =
  | { status: 'processed'; leadId: string; leadCode: string; ownerUserId: string | null; isNew: boolean; ms: number }
  | { status: 'ignored'; reason: string }
  | { status: 'failed'; error: string }
  | { status: 'skipped'; reason: string };

async function campaignForForm(tx: Tx, sourceKey: string, externalRef: string | undefined): Promise<string | null> {
  if (!externalRef) return null;
  const [row] = await tx
    .select({ campaignId: campaignChannels.campaignId })
    .from(campaignChannels)
    .innerJoin(leadSources, eq(leadSources.id, campaignChannels.sourceId))
    .where(and(eq(campaignChannels.externalRef, externalRef), eq(leadSources.key, sourceKey), eq(campaignChannels.isActive, true), isNull(campaignChannels.deletedAt)))
    .limit(1);
  return row?.campaignId ?? null;
}

async function listingByRef(tx: Tx, ref: string | undefined): Promise<string | null> {
  if (!ref) return null;
  const [l] = await tx
    .select({ id: listings.id })
    .from(listings)
    .where(and(sql`lower(${listings.code}) = ${ref.trim().toLowerCase()}`, isNull(listings.deletedAt)))
    .limit(1);
  return l?.id ?? null;
}

/**
 * Process one stored event. Safe to call more than once and from several places at the same time: the claim
 * (processed_at set while status is received or failed) lets exactly one caller run captureLead.
 */
export async function processEvent(orgId: string, eventId: string): Promise<ProcessOutcome> {
  const claimed = await withOrg({ orgId }, async (tx) => {
    const [ev] = await tx
      .update(inboundEvents)
      .set({ processedAt: new Date(), error: null })
      .where(and(eq(inboundEvents.id, eventId), isNull(inboundEvents.processedAt), inArray(inboundEvents.status, ['received', 'failed'])))
      .returning();
    if (!ev) return null;
    const provider = ev.provider as ProviderKey;
    const acc = await ensureAccount(tx, orgId, provider);
    return { ev, provider, config: configOf(acc) };
  });
  if (!claimed) return { status: 'skipped', reason: 'Already processed or in progress' };
  const { ev, provider, config } = claimed;
  const payload = ev.payload as unknown as StoredPayload;

  const finish = (patch: Partial<typeof inboundEvents.$inferInsert>) =>
    withOrg({ orgId }, (tx) => tx.update(inboundEvents).set(patch).where(eq(inboundEvents.id, eventId)));

  try {
    const norm = await normalizeEvent(provider, payload, {
      fetchMetaLead: (id) => metaAdapter().fetchLead(id),
      metaMappings: config.formMappings ?? {},
      live: liveMode(),
    });
    if (norm.status === 'ignored') {
      await finish({ status: 'ignored', error: norm.reason });
      return { status: 'ignored', reason: norm.reason };
    }
    if (norm.status === 'failed') {
      await finish({ status: 'failed', error: norm.error });
      return { status: 'failed', error: norm.error };
    }
    const { lead, mapping } = norm;
    const ctx = payload.ctx ?? {};
    const sourceKey = mapping?.sourceKey || norm.sourceKey || ctx.sourceKey || config.sourceKey || PROVIDER_BY_KEY[provider].sourceKey;
    const { campaignId, listingId } = await withOrg({ orgId }, async (tx) => ({
      campaignId: mapping?.campaignId || ctx.campaignId || (await campaignForForm(tx, sourceKey, lead.formId)) || config.defaultCampaignId || null,
      listingId: await listingByRef(tx, lead.hints.listingRef),
    }));
    const res: CaptureResult = await captureLead(toCaptureInput({ orgId, provider, lead, sourceKey, campaignId, listingId, intent: mapping?.intent ?? undefined }));
    await finish({ status: 'processed', error: null, resultRef: [{ table: 'leads', id: res.leadId }, { table: 'contacts', id: res.contactId }] });
    return { status: 'processed', leadId: res.leadId, leadCode: res.leadCode, ownerUserId: res.ownerUserId, isNew: res.isNew, ms: res.ms };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await finish({ status: 'failed', error: msg.slice(0, 1000), processedAt: null }).catch(() => undefined);
    return { status: 'failed', error: msg };
  }
}

