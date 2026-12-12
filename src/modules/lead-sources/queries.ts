// Read side for Settings > Integrations, the webhook logs viewer and the Integrations Playground.
import 'server-only';
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { campaigns, contacts, inboundEvents, integrationAccounts, leadSources, leads, projects, syncLogs, users } from '@/db/schema';
import { metaAdapter, type MetaFormMapping, type MetaPage } from '@/integrations/ads';
import { configOf, liveMode } from './accounts';
import { PROVIDERS, type ProviderKey } from './providers';

export interface ProviderCard {
  key: ProviderKey;
  status: 'connected' | 'error' | 'disconnected' | 'not_connected';
  isLive: boolean;
  connectedAt: string | null;
  error: string | null;
  hasSecret: boolean;
  secret: string | null;
  verifyToken: string | null;
  stats7d: { processed: number; failed: number; duplicate: number; ignored: number; received: number };
  lastEventAt: string | null;
}

export interface WebhookLogRow {
  id: string;
  provider: string;
  eventType: string;
  status: string;
  error: string | null;
  isSimulated: boolean;
  createdAt: string;
  processedAt: string | null;
  leadId: string | null;
  leadCode: string | null;
  idempotencyKey: string | null;
}

export interface SyncLogRow {
  id: string;
  kind: string;
  status: string;
  records: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface MetaSetup {
  pages: MetaPage[];
  mappings: Record<string, MetaFormMapping>;
  campaigns: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  sources: { key: string; name: string }[];
  syncLogs: SyncLogRow[];
  mode: 'mock' | 'live';
}

export interface IntegrationsData {
  live: boolean;
  cards: ProviderCard[];
}

const emptyStats = () => ({ processed: 0, failed: 0, duplicate: 0, ignored: 0, received: 0 });

export async function integrationsData(tx: Tx, showSecrets: boolean): Promise<IntegrationsData> {
  const since = new Date(Date.now() - 7 * 86400_000);
  const [accounts, stats] = await Promise.all([
    tx.select().from(integrationAccounts).where(and(isNull(integrationAccounts.userId), isNull(integrationAccounts.deletedAt), inArray(integrationAccounts.provider, PROVIDERS.map((p) => p.key)))),
    tx
      .select({ provider: inboundEvents.provider, status: inboundEvents.status, n: sql<number>`count(*)::int`, last: sql<string>`max(${inboundEvents.createdAt})::text` })
      .from(inboundEvents)
      .where(and(gte(inboundEvents.createdAt, since), inArray(inboundEvents.provider, PROVIDERS.map((p) => p.key))))
      .groupBy(inboundEvents.provider, inboundEvents.status),
  ]);
  const cards = PROVIDERS.map((p): ProviderCard => {
    const a = accounts.find((x) => x.provider === p.key && x.domain === p.domain);
    const c = configOf(a);
    const s = emptyStats();
    let last: string | null = null;
    for (const r of stats.filter((x) => x.provider === p.key)) {
      s[r.status] += r.n;
      if (!last || r.last > last) last = r.last;
    }
    return {
      key: p.key,
      status: a ? a.status : 'not_connected',
      isLive: !!a?.isLive,
      connectedAt: a?.connectedAt?.toISOString() ?? null,
      error: a?.error ?? null,
      hasSecret: !!c.secret,
      secret: showSecrets ? c.secret ?? null : null,
      verifyToken: showSecrets ? c.verifyToken ?? null : null,
      stats7d: s,
      lastEventAt: last ? new Date(last).toISOString() : null,
    };
  });
  return { live: liveMode(), cards };
}

export async function webhookLogs(tx: Tx, f: { provider?: string | null; status?: string | null; limit?: number } = {}): Promise<WebhookLogRow[]> {
  const conds = [inArray(inboundEvents.provider, PROVIDERS.map((p) => p.key))];
  if (f.provider) conds.push(eq(inboundEvents.provider, f.provider));
  if (f.status) conds.push(eq(inboundEvents.status, f.status as (typeof inboundEvents.$inferSelect)['status']));
  const rows = await tx
    .select({
      id: inboundEvents.id, provider: inboundEvents.provider, eventType: inboundEvents.eventType, status: inboundEvents.status, error: inboundEvents.error,
      isSimulated: inboundEvents.isSimulated, createdAt: inboundEvents.createdAt, processedAt: inboundEvents.processedAt, resultRef: inboundEvents.resultRef,
      idempotencyKey: inboundEvents.idempotencyKey,
    })
    .from(inboundEvents)
    .where(and(...conds))
    .orderBy(desc(inboundEvents.createdAt))
    .limit(Math.min(f.limit ?? 50, 200));
  const leadIds = rows.flatMap((r) => (r.resultRef ?? []).filter((x) => x.table === 'leads').map((x) => x.id));
  const codes = leadIds.length ? await tx.select({ id: leads.id, code: leads.code }).from(leads).where(inArray(leads.id, leadIds)) : [];
  return rows.map((r) => {
    const leadId = r.resultRef?.find((x) => x.table === 'leads')?.id ?? null;
    return {
      id: r.id, provider: r.provider, eventType: r.eventType, status: r.status, error: r.error, isSimulated: r.isSimulated,
      createdAt: r.createdAt.toISOString(), processedAt: r.processedAt?.toISOString() ?? null,
      leadId, leadCode: codes.find((c) => c.id === leadId)?.code ?? null, idempotencyKey: r.idempotencyKey,
    };
  });
}

export async function eventPayload(tx: Tx, id: string): Promise<Record<string, unknown> | null> {
  const [r] = await tx.select({ payload: inboundEvents.payload }).from(inboundEvents).where(eq(inboundEvents.id, id)).limit(1);
  return r?.payload ?? null;
}

export async function metaSetup(tx: Tx): Promise<MetaSetup> {
  const [acc] = await tx
    .select()
    .from(integrationAccounts)
    .where(and(eq(integrationAccounts.domain, 'meta_ads'), eq(integrationAccounts.provider, 'meta'), isNull(integrationAccounts.userId), isNull(integrationAccounts.deletedAt)))
    .limit(1);
  const adapter = metaAdapter();
  const [pages, camps, projs, srcs, logs] = await Promise.all([
    adapter.listPages().catch(() => [] as MetaPage[]),
    tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(isNull(campaigns.deletedAt)).orderBy(campaigns.name),
    tx.select({ id: projects.id, name: projects.name }).from(projects).where(isNull(projects.deletedAt)).orderBy(projects.name).limit(200),
    tx.select({ key: leadSources.key, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)).orderBy(leadSources.name),
    acc
      ? tx.select().from(syncLogs).where(eq(syncLogs.integrationAccountId, acc.id)).orderBy(desc(syncLogs.startedAt)).limit(10)
      : Promise.resolve([] as (typeof syncLogs.$inferSelect)[]),
  ]);
  return {
    pages,
    mappings: configOf(acc).formMappings ?? {},
    campaigns: camps,
    projects: projs,
    sources: srcs,
    mode: adapter.mode,
    syncLogs: logs.map((l) => ({
      id: l.id, kind: l.kind, status: l.status, records: l.records, error: l.error,
      startedAt: l.startedAt.toISOString(), finishedAt: l.finishedAt?.toISOString() ?? null,
    })),
  };
}

export interface EventResult {
  id: string;
  status: string;
  error: string | null;
  ms: number | null;
  lead: { id: string; code: string; source: string; subSource: string | null; owner: string | null } | null;
}

/** Outcome of events fired from the Playground, with the resulting lead, its source and owner. */
export async function eventResults(tx: Tx, ids: string[]): Promise<EventResult[]> {
  if (!ids.length) return [];
  const evs = await tx
    .select({ id: inboundEvents.id, status: inboundEvents.status, error: inboundEvents.error, resultRef: inboundEvents.resultRef, createdAt: inboundEvents.createdAt, processedAt: inboundEvents.processedAt })
    .from(inboundEvents)
    .where(inArray(inboundEvents.id, ids));
  // Duplicates point at the original event: show the original's lead.
  const origIds = evs.flatMap((e) => (e.resultRef ?? []).filter((r) => r.table === 'inbound_events').map((r) => r.id));
  const origs = origIds.length ? await tx.select({ id: inboundEvents.id, resultRef: inboundEvents.resultRef }).from(inboundEvents).where(inArray(inboundEvents.id, origIds)) : [];
  const leadIdOf = (e: (typeof evs)[number]): string | null => {
    const direct = e.resultRef?.find((r) => r.table === 'leads')?.id;
    if (direct) return direct;
    const o = e.resultRef?.find((r) => r.table === 'inbound_events')?.id;
    return origs.find((x) => x.id === o)?.resultRef?.find((r) => r.table === 'leads')?.id ?? null;
  };
  const leadIds = evs.map(leadIdOf).filter((x): x is string => !!x);
  const ls = leadIds.length ? await leadSummaries(tx, leadIds) : [];
  return ids.map((id) => {
    const e = evs.find((x) => x.id === id);
    if (!e) return { id, status: 'unknown', error: null, ms: null, lead: null };
    const lid = leadIdOf(e);
    return {
      id, status: e.status, error: e.error,
      ms: e.processedAt && e.status !== 'duplicate' ? e.processedAt.getTime() - e.createdAt.getTime() : null,
      lead: ls.find((l) => l.id === lid) ?? null,
    };
  });
}

export async function leadSummaries(tx: Tx, ids: string[]): Promise<NonNullable<EventResult['lead']>[]> {
  return tx
    .select({ id: leads.id, code: leads.code, source: leadSources.key, subSource: leads.subSource, owner: users.fullName })
    .from(leads)
    .innerJoin(leadSources, eq(leadSources.id, leads.sourceId))
    .leftJoin(users, eq(users.id, leads.ownerUserId))
    .where(inArray(leads.id, ids));
}

/** Most recent lead for a phone (simulated calls create leads through the telephony pipeline). */
export async function latestLeadForPhone(tx: Tx, phone10: string, sinceIso: string): Promise<EventResult['lead']> {
  const [row] = await tx
    .select({ id: leads.id })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(eq(contacts.phoneNormalized, phone10), gte(leads.updatedAt, new Date(sinceIso))))
    .orderBy(desc(leads.updatedAt))
    .limit(1);
  if (!row) return null;
  return (await leadSummaries(tx, [row.id]))[0] ?? null;
}
