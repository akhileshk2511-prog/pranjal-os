'use server';
// Campaign mutations: overview, tracking emails and numbers, input channels, SMS short codes, status.
import { randomBytes } from 'node:crypto';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { campaignChannels, campaigns, leadSources, smsShortCodes, trackingEmails, trackingNumbers } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { diff } from '@/lib/audit';
import { allocateTrackingNumber } from './numbers';
import {
  channelSchema, CHANNEL_SOURCES, idSchema, overviewSchema, shortCodeSchema, statusSchema, stepSchema, trackingEmailSchema, trackingNumberSchema,
} from './schema';
import { campaignCodeFrom, trackingEmailFor } from './utm';

const INBOUND_DOMAIN = process.env.INBOUND_EMAIL_DOMAIN ?? 'inbound.local';

type SourceCategory = (typeof leadSources.$inferInsert)['category'];
const CATEGORY: Record<string, SourceCategory> = {
  website_embed: 'website', hoarding: 'offline_media', print: 'offline_media', sms: 'messaging', tracking_email: 'email', tracking_number: 'phone',
};

async function ensureSource(tx: Tx, orgId: string, key: string): Promise<string> {
  const [s] = await tx.select({ id: leadSources.id }).from(leadSources).where(eq(leadSources.key, key)).limit(1);
  if (s) return s.id;
  const label = CHANNEL_SOURCES.find((c) => c.key === key)?.label ?? key.replaceAll('_', ' ');
  const [n] = await tx
    .insert(leadSources)
    .values({ organisationId: orgId, key, name: label.charAt(0).toUpperCase() + label.slice(1), category: CATEGORY[key] ?? 'manual' })
    .onConflictDoNothing()
    .returning({ id: leadSources.id });
  if (n) return n.id;
  const [again] = await tx.select({ id: leadSources.id }).from(leadSources).where(eq(leadSources.key, key)).limit(1);
  return again!.id;
}

async function campaignOrThrow(tx: Tx, id: string) {
  const [c] = await tx.select().from(campaigns).where(and(eq(campaigns.id, id), isNull(campaigns.deletedAt))).limit(1);
  if (!c) throw new ActionError('Campaign not found');
  return c;
}

async function uniqueCode(tx: Tx, wanted: string, exceptId?: string): Promise<string> {
  const base = wanted || 'campaign';
  for (let i = 0; i < 50; i++) {
    const code = i === 0 ? base : `${base.slice(0, 44)}-${i + 1}`;
    const [hit] = await tx
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(and(eq(campaigns.code, code), exceptId ? ne(campaigns.id, exceptId) : undefined))
      .limit(1);
    if (!hit) return code;
  }
  throw new ActionError('Could not find a free campaign code');
}

export const saveCampaignOverview = action(
  { module: 'campaigns', perm: 'create', input: overviewSchema, audit: { action: 'update', entityType: 'campaigns' } },
  async ({ tx, session, input, setAudit }) => {
    const values = {
      name: input.name,
      kind: input.kind,
      projectId: input.kind === 'project' ? input.projectId : null,
      microMarketIds: input.microMarketIds,
      ownerUserId: input.ownerUserId ?? session.userId,
      startDate: input.startDate,
      endDate: input.endDate,
      budgetPaise: input.budgetRupees != null ? input.budgetRupees * 100 : null,
      description: input.description ?? null,
    };
    if (input.id) {
      const before = await campaignOrThrow(tx, input.id);
      const code = input.code && input.code !== before.code ? await uniqueCode(tx, input.code, input.id) : before.code;
      await tx
        .update(campaigns)
        .set({ ...values, code, wizardStep: Math.max(before.wizardStep, 2), updatedBy: session.userId })
        .where(eq(campaigns.id, input.id));
      setAudit({ entityId: input.id, summary: `Updated campaign ${input.name}`, changes: diff(before as unknown as Record<string, unknown>, { ...values, code }) });
      return { id: input.id, code };
    }
    const code = await uniqueCode(tx, input.code ?? campaignCodeFrom(input.name));
    const [c] = await tx
      .insert(campaigns)
      .values({ ...values, code, organisationId: session.orgId, status: 'draft', wizardStep: 2, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: campaigns.id });
    setAudit({ entityId: c!.id, summary: `Created campaign ${input.name}` });
    return { id: c!.id, code };
  },
);

export const setWizardStep = action(
  { module: 'campaigns', perm: 'edit', input: stepSchema },
  async ({ tx, input }) => {
    await tx.update(campaigns).set({ wizardStep: sql`greatest(${campaigns.wizardStep}, ${input.step})` }).where(eq(campaigns.id, input.id));
    return { id: input.id };
  },
);

export const addTrackingEmail = action(
  { module: 'campaigns', perm: 'edit', input: trackingEmailSchema, audit: { action: 'create', entityType: 'tracking_emails' } },
  async ({ tx, session, input, setAudit }) => {
    const c = await campaignOrThrow(tx, input.campaignId);
    const tag = input.tag || c.code;
    const address = trackingEmailFor(tag, INBOUND_DOMAIN);
    const [dupe] = await tx.select({ id: trackingEmails.id }).from(trackingEmails).where(and(eq(trackingEmails.address, address), isNull(trackingEmails.deletedAt))).limit(1);
    if (dupe) throw new ActionError('That tracking email is already in use', { tag: ['Pick a different tag'] });
    const sourceId = input.sourceKey ? await ensureSource(tx, session.orgId, input.sourceKey) : null;
    const [row] = await tx
      .insert(trackingEmails)
      .values({ organisationId: session.orgId, campaignId: c.id, sourceId, address, parser: input.parser ?? null, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: trackingEmails.id, address: trackingEmails.address });
    setAudit({ entityId: row!.id, summary: `Tracking email ${address} for ${c.name}` });
    return row!;
  },
);

export const allocateNumber = action(
  { module: 'campaigns', perm: 'edit', input: trackingNumberSchema, audit: { action: 'create', entityType: 'tracking_numbers' } },
  async ({ tx, session, input, setAudit }) => {
    const c = await campaignOrThrow(tx, input.campaignId);
    const n = await allocateTrackingNumber(tx, session.orgId, input.label);
    const sourceId = await ensureSource(tx, session.orgId, input.sourceKey || 'inbound_call');
    const [row] = await tx
      .insert(trackingNumbers)
      .values({
        organisationId: session.orgId, campaignId: c.id, sourceId, provider: n.provider as 'mock', number: n.number,
        label: input.label, forwardTo: input.forwardTo ?? null, createdBy: session.userId, updatedBy: session.userId,
      })
      .returning({ id: trackingNumbers.id, number: trackingNumbers.number });
    setAudit({ entityId: row!.id, summary: `Tracking number ${n.number} (${input.label}) for ${c.name}` });
    return row!;
  },
);

export const addChannel = action(
  { module: 'campaigns', perm: 'edit', input: channelSchema, audit: { action: 'create', entityType: 'campaign_channels' } },
  async ({ tx, session, input, setAudit }) => {
    const c = await campaignOrThrow(tx, input.campaignId);
    const sourceId = await ensureSource(tx, session.orgId, input.sourceKey);
    const isEmbed = input.sourceKey === 'website_embed';
    const externalRef = isEmbed ? `fk_${randomBytes(9).toString('base64url')}` : (input.externalRef ?? null);
    const [row] = await tx
      .insert(campaignChannels)
      .values({
        organisationId: session.orgId, campaignId: c.id, sourceId, subSource: input.subSource ?? null, externalRef,
        config: isEmbed ? { allowedOrigins: (input.allowedOrigins ?? []).map((o) => new URL(o).origin) } : {},
        createdBy: session.userId, updatedBy: session.userId,
      })
      .returning({ id: campaignChannels.id, externalRef: campaignChannels.externalRef });
    setAudit({ entityId: row!.id, summary: `Channel ${input.sourceKey} added to ${c.name}` });
    return row!;
  },
);

export const updateEmbedOrigins = action(
  { module: 'campaigns', perm: 'edit', input: z.object({ channelId: z.uuid(), allowedOrigins: z.array(z.url().max(200)).max(10) }), audit: { action: 'update', entityType: 'campaign_channels' } },
  async ({ tx, input, setAudit }) => {
    const origins = input.allowedOrigins.map((o) => new URL(o).origin);
    await tx.update(campaignChannels).set({ config: { allowedOrigins: origins } }).where(eq(campaignChannels.id, input.channelId));
    setAudit({ entityId: input.channelId, summary: `Allowed sites: ${origins.join(', ') || 'none'}` });
    return { id: input.channelId };
  },
);

export const addShortCode = action(
  { module: 'campaigns', perm: 'edit', input: shortCodeSchema, audit: { action: 'create', entityType: 'sms_short_codes' } },
  async ({ tx, session, input, setAudit }) => {
    const c = await campaignOrThrow(tx, input.campaignId);
    const [dupe] = await tx
      .select({ id: smsShortCodes.id })
      .from(smsShortCodes)
      .where(and(eq(smsShortCodes.shortCode, input.shortCode), eq(smsShortCodes.keyword, input.keyword), isNull(smsShortCodes.deletedAt)))
      .limit(1);
    if (dupe) throw new ActionError('That keyword is already taken on this short code', { keyword: ['Already in use'] });
    const [row] = await tx
      .insert(smsShortCodes)
      .values({ organisationId: session.orgId, campaignId: c.id, shortCode: input.shortCode, keyword: input.keyword, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: smsShortCodes.id });
    setAudit({ entityId: row!.id, summary: `SMS keyword ${input.keyword} to ${input.shortCode} for ${c.name}` });
    return row!;
  },
);

const removeSchema = z.object({ kind: z.enum(['email', 'number', 'channel', 'short_code']), id: z.uuid(), restore: z.boolean().optional() });
const TABLE = { email: trackingEmails, number: trackingNumbers, channel: campaignChannels, short_code: smsShortCodes } as const;

/** Soft remove (or restore, for the undo toast) a tracking entry. */
export const removeTrackingEntry = action(
  { module: 'campaigns', perm: 'edit', input: removeSchema, audit: { action: 'delete', entityType: 'campaign_tracking' } },
  async ({ tx, session, input, setAudit }) => {
    const t = TABLE[input.kind];
    await tx
      .update(t)
      .set({ deletedAt: input.restore ? null : new Date(), updatedBy: session.userId })
      .where(eq(t.id, input.id));
    setAudit({ entityId: input.id, summary: `${input.restore ? 'Restored' : 'Removed'} ${input.kind.replace('_', ' ')}` });
    return { id: input.id };
  },
);

export const setCampaignStatus = action(
  { module: 'campaigns', perm: 'edit', input: statusSchema, audit: { action: 'update', entityType: 'campaigns' } },
  async ({ tx, session, input, setAudit }) => {
    const c = await campaignOrThrow(tx, input.id);
    if (input.status === 'active' && !c.name) throw new ActionError('Finish the overview first');
    await tx
      .update(campaigns)
      .set({ status: input.status, ...(input.status === 'active' ? { wizardStep: 6 } : {}), updatedBy: session.userId })
      .where(eq(campaigns.id, input.id));
    setAudit({ entityId: c.id, summary: `${c.name}: ${c.status} to ${input.status}`, changes: { status: { from: c.status, to: input.status } } });
    return { id: c.id, status: input.status };
  },
);

export const deleteCampaign = action(
  { module: 'campaigns', perm: 'delete', input: idSchema.extend({ restore: z.boolean().optional() }), audit: { action: 'delete', entityType: 'campaigns' } },
  async ({ tx, session, input, setAudit }) => {
    await tx.update(campaigns).set({ deletedAt: input.restore ? null : new Date(), updatedBy: session.userId }).where(eq(campaigns.id, input.id));
    setAudit({ entityId: input.id, summary: input.restore ? 'Restored campaign' : 'Deleted campaign' });
    return { id: input.id };
  },
);
