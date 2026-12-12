import 'server-only';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import {
  campaignChannels, campaigns, leadSources, leads, microMarkets, projects, smsShortCodes, trackingEmails, trackingNumbers, users,
} from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import type { CampaignKind, CampaignStatus } from './schema';

export interface CampaignRow {
  id: string;
  name: string;
  code: string;
  kind: CampaignKind;
  status: CampaignStatus;
  projectName: string | null;
  localities: string[];
  ownerName: string | null;
  startDate: string | null;
  endDate: string | null;
  budgetPaise: number | null;
  wizardStep: number;
  leads: number;
  leads30d: number;
  won: number;
  numbers: number;
  emails: number;
  channels: number;
  /** Cost per lead in paise, when a budget is set and there are leads. */
  cplPaise: number | null;
  createdAt: string;
}

export interface CampaignDetail extends Omit<CampaignRow, 'channels'> {
  channelCount: number;
  projectId: string | null;
  microMarketIds: string[];
  ownerUserId: string | null;
  description: string | null;
  trackingEmails: { id: string; address: string; sourceKey: string | null; parser: string | null; isActive: boolean }[];
  trackingNumbers: { id: string; number: string; label: string | null; provider: string; sourceKey: string | null; forwardTo: string | null; isActive: boolean }[];
  channels: { id: string; sourceKey: string; sourceName: string; subSource: string | null; externalRef: string | null; allowedOrigins: string[]; isActive: boolean }[];
  shortCodes: { id: string; shortCode: string; keyword: string; isActive: boolean }[];
}

export interface CampaignOptions {
  projects: { id: string; name: string }[];
  microMarkets: { id: string; name: string }[];
  owners: { id: string; name: string }[];
}

const ctx = (s: Session) => ({ orgId: s.orgId, userId: s.userId });

export async function campaignOptions(session: Session): Promise<CampaignOptions> {
  return withOrg(ctx(session), async (tx) => {
    const [p, m, u] = await Promise.all([
      tx.select({ id: projects.id, name: projects.name }).from(projects).where(isNull(projects.deletedAt)).orderBy(asc(projects.name)),
      tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
      tx
        .select({ id: users.id, name: users.fullName })
        .from(users)
        .where(and(isNull(users.deletedAt), eq(users.isActive, true)))
        .orderBy(asc(users.fullName)),
    ]);
    return { projects: p, microMarkets: m, owners: u };
  });
}

type Base = Omit<CampaignRow, 'leads' | 'leads30d' | 'won' | 'numbers' | 'emails' | 'channels' | 'cplPaise' | 'localities'> & { microMarketIds: string[] };

async function baseRows(tx: Parameters<Parameters<typeof withOrg>[1]>[0], ids?: string[]): Promise<Base[]> {
  const rows = await tx
    .select({
      id: campaigns.id,
      name: campaigns.name,
      code: campaigns.code,
      kind: campaigns.kind,
      status: campaigns.status,
      projectName: projects.name,
      microMarketIds: campaigns.microMarketIds,
      ownerName: users.fullName,
      startDate: campaigns.startDate,
      endDate: campaigns.endDate,
      budgetPaise: campaigns.budgetPaise,
      wizardStep: campaigns.wizardStep,
      createdAt: campaigns.createdAt,
    })
    .from(campaigns)
    .leftJoin(projects, eq(projects.id, campaigns.projectId))
    .leftJoin(users, eq(users.id, campaigns.ownerUserId))
    .where(and(isNull(campaigns.deletedAt), ids ? inArray(campaigns.id, ids) : undefined))
    .orderBy(desc(campaigns.createdAt));
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

async function withStats(tx: Parameters<Parameters<typeof withOrg>[1]>[0], base: Base[]): Promise<CampaignRow[]> {
  if (base.length === 0) return [];
  const ids = base.map((b) => b.id);
  const [leadStats, nums, mails, chans, mm] = await Promise.all([
    tx
      .select({
        id: leads.campaignId,
        total: sql<number>`count(*)::int`,
        recent: sql<number>`count(*) filter (where ${leads.createdAt} > now() - interval '30 days')::int`,
        won: sql<number>`count(*) filter (where ${leads.status} = 'won')::int`,
      })
      .from(leads)
      .where(and(inArray(leads.campaignId, ids), isNull(leads.deletedAt)))
      .groupBy(leads.campaignId),
    tx.select({ id: trackingNumbers.campaignId, n: sql<number>`count(*)::int` }).from(trackingNumbers).where(and(inArray(trackingNumbers.campaignId, ids), isNull(trackingNumbers.deletedAt))).groupBy(trackingNumbers.campaignId),
    tx.select({ id: trackingEmails.campaignId, n: sql<number>`count(*)::int` }).from(trackingEmails).where(and(inArray(trackingEmails.campaignId, ids), isNull(trackingEmails.deletedAt))).groupBy(trackingEmails.campaignId),
    tx.select({ id: campaignChannels.campaignId, n: sql<number>`count(*)::int` }).from(campaignChannels).where(and(inArray(campaignChannels.campaignId, ids), isNull(campaignChannels.deletedAt))).groupBy(campaignChannels.campaignId),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets),
  ]);
  const by = <T extends { id: string | null }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
  const ls = by(leadStats), ns = by(nums), es = by(mails), cs = by(chans);
  const mmName = new Map(mm.map((m) => [m.id, m.name]));
  return base.map(({ microMarketIds, ...b }) => {
    const l = ls.get(b.id);
    const total = l?.total ?? 0;
    return {
      ...b,
      localities: microMarketIds.map((id) => mmName.get(id)).filter((x): x is string => !!x),
      leads: total,
      leads30d: l?.recent ?? 0,
      won: l?.won ?? 0,
      numbers: ns.get(b.id)?.n ?? 0,
      emails: es.get(b.id)?.n ?? 0,
      channels: cs.get(b.id)?.n ?? 0,
      cplPaise: b.budgetPaise && total > 0 ? Math.round(b.budgetPaise / total) : null,
    };
  });
}

export async function listCampaigns(session: Session): Promise<CampaignRow[]> {
  return withOrg(ctx(session), async (tx) => withStats(tx, await baseRows(tx)));
}

export async function getCampaign(session: Session, id: string): Promise<CampaignDetail | null> {
  return withOrg(ctx(session), async (tx) => {
    const base = await baseRows(tx, [id]);
    const [row] = await withStats(tx, base);
    if (!row) return null;
    const [extra] = await tx
      .select({ projectId: campaigns.projectId, microMarketIds: campaigns.microMarketIds, ownerUserId: campaigns.ownerUserId, description: campaigns.description })
      .from(campaigns)
      .where(eq(campaigns.id, id));
    const [em, nu, ch, sc] = await Promise.all([
      tx
        .select({ id: trackingEmails.id, address: trackingEmails.address, sourceKey: leadSources.key, parser: trackingEmails.parser, isActive: trackingEmails.isActive })
        .from(trackingEmails)
        .leftJoin(leadSources, eq(leadSources.id, trackingEmails.sourceId))
        .where(and(eq(trackingEmails.campaignId, id), isNull(trackingEmails.deletedAt)))
        .orderBy(asc(trackingEmails.createdAt)),
      tx
        .select({
          id: trackingNumbers.id, number: trackingNumbers.number, label: trackingNumbers.label, provider: trackingNumbers.provider,
          sourceKey: leadSources.key, forwardTo: trackingNumbers.forwardTo, isActive: trackingNumbers.isActive,
        })
        .from(trackingNumbers)
        .leftJoin(leadSources, eq(leadSources.id, trackingNumbers.sourceId))
        .where(and(eq(trackingNumbers.campaignId, id), isNull(trackingNumbers.deletedAt)))
        .orderBy(asc(trackingNumbers.createdAt)),
      tx
        .select({
          id: campaignChannels.id, sourceKey: leadSources.key, sourceName: leadSources.name, subSource: campaignChannels.subSource,
          externalRef: campaignChannels.externalRef, config: campaignChannels.config, isActive: campaignChannels.isActive,
        })
        .from(campaignChannels)
        .innerJoin(leadSources, eq(leadSources.id, campaignChannels.sourceId))
        .where(and(eq(campaignChannels.campaignId, id), isNull(campaignChannels.deletedAt)))
        .orderBy(asc(campaignChannels.createdAt)),
      tx
        .select({ id: smsShortCodes.id, shortCode: smsShortCodes.shortCode, keyword: smsShortCodes.keyword, isActive: smsShortCodes.isActive })
        .from(smsShortCodes)
        .where(and(eq(smsShortCodes.campaignId, id), isNull(smsShortCodes.deletedAt)))
        .orderBy(asc(smsShortCodes.createdAt)),
    ]);
    return {
      ...row,
      channelCount: row.channels,
      projectId: extra?.projectId ?? null,
      microMarketIds: extra?.microMarketIds ?? [],
      ownerUserId: extra?.ownerUserId ?? null,
      description: extra?.description ?? null,
      trackingEmails: em,
      trackingNumbers: nu.map((n) => ({ ...n, provider: String(n.provider) })),
      channels: ch.map(({ config, ...c }) => ({
        ...c,
        allowedOrigins: Array.isArray((config as { allowedOrigins?: unknown }).allowedOrigins) ? ((config as { allowedOrigins: string[] }).allowedOrigins) : [],
      })),
      shortCodes: sc,
    };
  });
}
