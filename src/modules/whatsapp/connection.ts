// The organisation's own WhatsApp number (Meta Cloud API). Saved from Settings, WhatsApp as one integration_accounts
// row (domain whatsapp, provider meta_cloud): token and app secret encrypted, the rest in config. The WHATSAPP_* env
// keys still work when nothing is saved. Messages only leave when LIVE_MODE=true.
import 'server-only';
import { createHmac } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { integrationAccounts } from '@/db/schema';
import { activeWhatsApp, MetaCloudWhatsApp, type WhatsAppAdapter } from '@/integrations/whatsapp';
import { open, seal } from '@/lib/security/crypto';
import { DEFAULT_BOT, type BotSettings } from './types';

const DOMAIN = 'whatsapp' as const;
const PROVIDER = 'meta_cloud';

export interface WaSecrets {
  token: string;
  appSecret: string;
}
export interface WaConfig {
  phoneNumberId?: string;
  wabaId?: string;
  displayPhone?: string | null;
  verifiedName?: string | null;
  quality?: string | null;
  messagingLimit?: string | null;
  checkedAt?: string;
  /** Create a lead when someone new writes to us. */
  autoLead?: boolean;
  bot?: Partial<BotSettings>;
}
export type WaAccountRow = typeof integrationAccounts.$inferSelect;

export interface WaConnection extends WaSecrets {
  phoneNumberId: string;
  wabaId: string | null;
}

export const isLiveMode = (): boolean => process.env.LIVE_MODE === 'true';

export async function waAccount(tx: Tx): Promise<WaAccountRow | null> {
  const [r] = await tx
    .select()
    .from(integrationAccounts)
    .where(and(eq(integrationAccounts.domain, DOMAIN), eq(integrationAccounts.provider, PROVIDER), isNull(integrationAccounts.userId), isNull(integrationAccounts.deletedAt)))
    .limit(1);
  return r ?? null;
}

export const waConfig = (a: WaAccountRow | null): WaConfig => (a?.config ?? {}) as WaConfig;

export function botSettings(c: WaConfig): BotSettings {
  return { ...DEFAULT_BOT, ...c.bot };
}

const aad = (orgId: string): string => `whatsapp:${orgId}`;

export function sealSecrets(orgId: string, s: WaSecrets): string {
  return seal(JSON.stringify(s), aad(orgId));
}

export function secretsOf(a: WaAccountRow | null): WaSecrets | null {
  if (!a?.credentialsEncrypted) return null;
  return JSON.parse(open(a.credentialsEncrypted, aad(a.organisationId))) as WaSecrets;
}

/** Credentials to use now: the saved connection, else the env keys. Null when there is neither. */
export async function waConnection(tx: Tx): Promise<WaConnection | null> {
  const a = await waAccount(tx);
  if (a?.credentialsEncrypted || waConfig(a).phoneNumberId) {
    const s = a!.status === 'connected' ? secretsOf(a) : null;
    const c = waConfig(a);
    return s && c.phoneNumberId ? { ...s, phoneNumberId: c.phoneNumberId, wabaId: c.wabaId ?? null } : null;
  }
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneNumberId, META_APP_SECRET: appSecret, WHATSAPP_WABA_ID: wabaId } = process.env;
  return token && phoneNumberId && appSecret ? { token, phoneNumberId, appSecret, wabaId: wabaId ?? null } : null;
}

export const waConnectionFor = (orgId: string): Promise<WaConnection | null> => withOrg({ orgId }, waConnection);

/** The adapter to send with. In live mode an unconnected number is an error, never a pretend send. */
export async function whatsappSender(tx: Tx): Promise<WhatsAppAdapter> {
  if (!isLiveMode()) return activeWhatsApp();
  const c = await waConnection(tx);
  if (c) return new MetaCloudWhatsApp({ token: c.token, phoneNumberId: c.phoneNumberId });
  const a = activeWhatsApp();
  if (!a.live) throw new Error('WhatsApp is not connected. Connect your number in Settings, WhatsApp.');
  return a;
}

/** Token Meta echoes when the webhook is set up. Derived, so it can be shown before anything is saved. */
export function webhookVerifyToken(orgId: string): string {
  if (process.env.WHATSAPP_VERIFY_TOKEN) return process.env.WHATSAPP_VERIFY_TOKEN;
  const key = process.env.AUTH_SECRET;
  if (!key) throw new Error('AUTH_SECRET is not set');
  return createHmac('sha256', key).update(`whatsapp-verify:${orgId}`).digest('base64url').slice(0, 32);
}

/** Merge into the saved config (creating the row when needed for bot settings before connecting). */
export async function patchWaConfig(tx: Tx, orgId: string, userId: string | null, patch: WaConfig, columns: Partial<typeof integrationAccounts.$inferInsert> = {}): Promise<WaAccountRow> {
  const cur = await waAccount(tx);
  const config = { ...waConfig(cur), ...patch } as Record<string, unknown>;
  if (cur) {
    const [r] = await tx.update(integrationAccounts).set({ config, updatedBy: userId, updatedAt: new Date(), ...columns }).where(eq(integrationAccounts.id, cur.id)).returning();
    return r!;
  }
  const [r] = await tx
    .insert(integrationAccounts)
    .values({ organisationId: orgId, domain: DOMAIN, provider: PROVIDER, name: 'WhatsApp', status: 'disconnected', createdBy: userId, config, ...columns })
    .returning();
  return r!;
}
