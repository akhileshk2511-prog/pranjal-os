'use server';
// Settings, WhatsApp: connect the number, check it, disconnect, new-lead and bot settings.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { integrationAccounts } from '@/db/schema';
import { llmMode } from '@/integrations/llm';
import { explainMetaError } from '@/integrations/meta/graph';
import { getMessagingLimit, getPhone, isSubscribed, listPhones, registerPhone, secretMatchesToken, subscribeApp } from '@/integrations/whatsapp/meta-admin';
import { action, ActionError } from '@/lib/action';
import { isLiveMode, patchWaConfig, sealSecrets, secretsOf, waAccount, waConnection } from './connection';

/** Runs one Meta call and turns a failure into a sentence the person can act on. */
async function step<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new ActionError(`${what}: ${explainMetaError(e)}`);
  }
}

const metaId = (what: string) => z.string().trim().regex(/^\d{5,30}$/, `${what} is a long number from WhatsApp, API Setup. It is not the phone number itself.`);

const connectInput = z.object({
  phoneNumberId: metaId('The phone number ID'),
  wabaId: metaId('The WhatsApp Business Account ID'),
  token: z.string().trim().max(2000).optional(),
  appSecret: z.string().trim().max(200).optional(),
  pin: z.string().trim().regex(/^\d{6}$/, 'The PIN is 6 digits').optional().or(z.literal('')),
});

export const connectWhatsApp = action(
  { module: 'integrations', perm: 'edit', input: connectInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    const saved = secretsOf(await waAccount(tx));
    const token = input.token || saved?.token;
    const appSecret = input.appSecret || saved?.appSecret;
    if (!token) throw new ActionError('Paste the permanent access token', { token: ['Paste the permanent access token'] });
    if (!appSecret) throw new ActionError('Paste the app secret', { appSecret: ['Paste the app secret'] });

    const phone = await step('Reading the number', () => getPhone(token, input.phoneNumberId));
    const phones = await step('Reading the WhatsApp account', () => listPhones(token, input.wabaId));
    if (!phones.some((p) => p.id === input.phoneNumberId)) {
      const known = phones.slice(0, 5).map((p) => `${p.display_phone_number ?? 'number'} (${p.id})`).join(', ');
      throw new ActionError(`This phone number ID is not in that WhatsApp account. ${known ? `Meta lists: ${known}.` : 'Meta lists no numbers there.'}`, { phoneNumberId: ['Not in this WhatsApp account'] });
    }
    if ((await secretMatchesToken(token, appSecret)) === false) {
      throw new ActionError('The app secret is not from the same Meta app as the token. Copy it from App settings, Basic.', { appSecret: ['Not from the same Meta app as the token'] });
    }
    if (input.pin) await step('Registering the number', () => registerPhone(token, input.phoneNumberId, input.pin!));
    await step('Subscribing to messages', () => subscribeApp(token, input.wabaId));
    const messagingLimit = await getMessagingLimit(token, input.phoneNumberId);

    const now = new Date();
    const row = await patchWaConfig(
      tx,
      session.orgId,
      session.userId,
      {
        phoneNumberId: input.phoneNumberId,
        wabaId: input.wabaId,
        displayPhone: phone.display_phone_number ?? null,
        verifiedName: phone.verified_name ?? null,
        quality: phone.quality_rating ?? null,
        messagingLimit,
        checkedAt: now.toISOString(),
      },
      { credentialsEncrypted: sealSecrets(session.orgId, { token, appSecret }), status: 'connected', isLive: isLiveMode(), error: null, connectedAt: now },
    );
    setAudit({ entityId: row.id, summary: `Connected WhatsApp ${phone.display_phone_number ?? input.phoneNumberId}` });
    return { id: row.id, displayPhone: phone.display_phone_number ?? null };
  },
);

/** Reads the number and the subscription again, and stores the answer. */
export const checkWhatsApp = action({ module: 'integrations', perm: 'edit', input: z.object({}) }, async ({ tx, session }): Promise<{ ok: boolean; message: string }> => {
  const conn = await waConnection(tx);
  if (!conn) throw new ActionError('WhatsApp is not connected yet');
  try {
    const phone = await getPhone(conn.token, conn.phoneNumberId);
    const subscribed = conn.wabaId ? await isSubscribed(conn.token, conn.wabaId) : null;
    const messagingLimit = await getMessagingLimit(conn.token, conn.phoneNumberId);
    const error = subscribed === false ? 'Meta is not sending us messages for this account. Connect again to switch that on.' : null;
    if (await waAccount(tx)) {
      await patchWaConfig(tx, session.orgId, session.userId, { displayPhone: phone.display_phone_number ?? null, verifiedName: phone.verified_name ?? null, quality: phone.quality_rating ?? null, messagingLimit, checkedAt: new Date().toISOString() }, { error });
    }
    return error ? { ok: false, message: error } : { ok: true, message: `${phone.display_phone_number ?? 'The number'} is working` };
  } catch (e) {
    const message = explainMetaError(e);
    if (await waAccount(tx)) await patchWaConfig(tx, session.orgId, session.userId, { checkedAt: new Date().toISOString() }, { error: message });
    return { ok: false, message };
  }
});

/** Forgets the token and secret. Chats stay. */
export const disconnectWhatsApp = action(
  { module: 'integrations', perm: 'edit', input: z.object({}), audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, setAudit }) => {
    const a = await waAccount(tx);
    if (!a) throw new ActionError('This number is connected through the server settings, so it has to be removed there');
    await tx.update(integrationAccounts).set({ status: 'disconnected', isLive: false, credentialsEncrypted: null, error: null, updatedBy: session.userId, updatedAt: new Date() }).where(eq(integrationAccounts.id, a.id));
    setAudit({ entityId: a.id, summary: 'Disconnected WhatsApp' });
    return { id: a.id };
  },
);

const behaviourInput = z.object({
  autoLead: z.boolean(),
  bot: z.object({ enabled: z.boolean(), instructions: z.string().trim().max(4000), maxReplies: z.number().int().min(1).max(20) }),
});

export const saveWhatsAppBehaviour = action(
  { module: 'integrations', perm: 'edit', input: behaviourInput, audit: { action: 'update', entityType: 'integration_accounts' } },
  async ({ tx, session, input, setAudit }) => {
    if (input.bot.enabled && isLiveMode() && llmMode() !== 'live') throw new ActionError('Add the Claude API key (ANTHROPIC_API_KEY) on the server before switching the bot on');
    // Saving here must not hide a number that is connected through env keys.
    const existing = await waAccount(tx);
    if (!existing && (await waConnection(tx))) throw new ActionError('This number is connected through the server settings. Connect it on this screen first.');
    const row = await patchWaConfig(tx, session.orgId, session.userId, input);
    setAudit({ entityId: row.id, summary: `WhatsApp bot ${input.bot.enabled ? 'on' : 'off'}, new leads ${input.autoLead ? 'on' : 'off'}` });
    return { id: row.id };
  },
);
