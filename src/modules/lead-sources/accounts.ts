// Integration accounts for inbound lead providers: one row per org and provider in integration_accounts.
// In mock mode (LIVE_MODE is not "true") an account is created on first use with a random shared secret,
// so the Playground and local webhooks work out of the box. In live mode an account must be connected first.
import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { integrationAccounts } from '@/db/schema';
import type { MetaFormMapping } from '@/integrations/ads';
import { openFields, sealFields } from '@/lib/security/crypto';
import { PROVIDER_BY_KEY, type ProviderKey } from './providers';

export type AccountRow = typeof integrationAccounts.$inferSelect;

/** Shape of integration_accounts.config for lead providers. */
export interface LeadAccountConfig {
  /** Shared token or HMAC secret for webhook verification (mock and dev). Live keys come from env. */
  secret?: string;
  /** Meta: verify token for the GET subscription handshake. */
  verifyToken?: string;
  /** Meta: per-form mapping keyed by form id. */
  formMappings?: Record<string, MetaFormMapping>;
  /** Default campaign for every lead from this provider when nothing more specific matches. */
  defaultCampaignId?: string | null;
  /** Override the lead source key (defaults to the provider's). */
  sourceKey?: string;
  pages?: { id: string; name: string }[];
}

export const liveMode = (): boolean => process.env.LIVE_MODE === 'true';

/** Config fields that hold secrets; they are stored sealed (AES-256-GCM) and opened on read. */
export const SECRET_FIELDS = ['secret', 'verifyToken'] as const;

export function configOf(a: Pick<AccountRow, 'config'> | null | undefined): LeadAccountConfig {
  return openFields((a?.config ?? {}) as Record<string, unknown>, SECRET_FIELDS) as LeadAccountConfig;
}

/** Seals secret fields before the config is written. Always pass configs through this on insert or update. */
export function sealConfig(c: LeadAccountConfig): Record<string, unknown> {
  return sealFields(c as Record<string, unknown>, SECRET_FIELDS);
}

export function newSecret(): string {
  return randomBytes(24).toString('base64url');
}

export async function getAccount(tx: Tx, provider: ProviderKey): Promise<AccountRow | null> {
  const p = PROVIDER_BY_KEY[provider];
  const [row] = await tx
    .select()
    .from(integrationAccounts)
    .where(and(eq(integrationAccounts.domain, p.domain), eq(integrationAccounts.provider, provider), isNull(integrationAccounts.userId), isNull(integrationAccounts.deletedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * Account for a provider, creating a connected mock account when none exists and LIVE_MODE is off.
 * Serialised per org and provider with an advisory lock so concurrent first deliveries create one row.
 */
export async function ensureAccount(tx: Tx, orgId: string, provider: ProviderKey): Promise<AccountRow | null> {
  const existing = await getAccount(tx, provider);
  if (existing || liveMode()) return existing;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lead-acct:${orgId}:${provider}`}))`);
  const again = await getAccount(tx, provider);
  if (again) return again;
  const p = PROVIDER_BY_KEY[provider];
  const config: LeadAccountConfig = { secret: newSecret(), ...(provider === 'meta' ? { verifyToken: newSecret(), formMappings: {} } : {}) };
  const [row] = await tx
    .insert(integrationAccounts)
    .values({ organisationId: orgId, domain: p.domain, provider, name: p.name, status: 'connected', isLive: false, config: sealConfig(config), connectedAt: new Date() })
    .returning();
  return row ?? null;
}
