// Places an outbound call (server only): writes the call row, asks the telephony adapter to dial, returns
// display-safe data. Shared by startCall (user action), Insta call (worker) and the dialer.
import 'server-only';
import { and, eq, inArray, isNull, gt } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { calls, organisations, suppressionList, users } from '@/db/schema';
import { activeTelephony } from '@/integrations/telephony';
import { maskPhone } from '@/lib/rbac';
import { phoneDigits } from './service';

export interface TelephonySettings {
  /** Default caller ID for service calls (enquired leads). */
  callerId?: string | null;
  /** 140-series number for promotional (cold) lists. */
  promoCallerId?: string | null;
  /** Bridge the owner and a brand new lead automatically. Mock only until LIVE_MODE. */
  instaCall?: boolean;
  /** Record calls (consent line is played by the provider). */
  record?: boolean;
}

export async function telephonySettings(tx: Tx, orgId: string): Promise<TelephonySettings> {
  const [o] = await tx.select({ s: organisations.settings }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
  const s = (o?.s as Record<string, unknown> | undefined)?.telephony;
  return (s && typeof s === 'object' ? s : {}) as TelephonySettings;
}

export class PlaceCallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaceCallError';
  }
}

/** Opt-outs and complaints always block. The national DND registry blocks only promotional (cold) calls. */
export async function suppressionFor(tx: Tx, phone: string, promotional: boolean): Promise<string | null> {
  const key = phoneDigits(phone);
  const rows = await tx
    .select({ reason: suppressionList.reason, value: suppressionList.value })
    .from(suppressionList)
    .where(and(isNull(suppressionList.deletedAt), isNull(suppressionList.channel)));
  const hit = rows.find((r) => phoneDigits(r.value) === key && (promotional || r.reason !== 'dnd_registry'));
  return hit?.reason ?? null;
}

export interface PlaceCallInput {
  orgId: string;
  userId: string;
  customerPhone: string;
  leadId: string | null;
  contactId: string | null;
  queueId?: string | null;
  queueItemId?: string | null;
  callerId?: string | null;
  promotional?: boolean;
  insta?: boolean;
}

export interface PlacedCall {
  callId: string;
  status: 'queued' | 'ringing';
  maskedNumber: string;
  provider: string;
}

const ACTIVE = ['queued', 'ringing', 'in_progress'] as const;

export async function placeCall(tx: Tx, input: PlaceCallInput): Promise<PlacedCall> {
  const key = phoneDigits(input.customerPhone);
  if (key.length !== 10) throw new PlaceCallError('This contact has no valid phone number');
  const e164 = `+91${key}`;

  const blocked = await suppressionFor(tx, e164, !!input.promotional);
  if (blocked) throw new PlaceCallError('This number is on the do-not-call list');

  // One live call per user. Calls stuck for more than 15 minutes (worker down) do not block.
  const [busy] = await tx
    .select({ id: calls.id })
    .from(calls)
    .where(and(eq(calls.userId, input.userId), inArray(calls.status, [...ACTIVE]), gt(calls.createdAt, new Date(Date.now() - 15 * 60_000))))
    .limit(1);
  if (busy) throw new PlaceCallError('You are already on a call. Hang up first.');

  const adapter = activeTelephony();
  const [agent] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, input.userId)).limit(1);
  // The mock never dials anyone; a live adapter needs the agent's own phone to ring first.
  const agentNumber = agent?.phone ?? (adapter.live ? null : '+919000000000');
  if (!agentNumber) throw new PlaceCallError('Add your mobile number to your profile to place calls');

  const settings = await telephonySettings(tx, input.orgId);
  const callerId = input.callerId ?? (input.promotional ? settings.promoCallerId : settings.callerId) ?? null;

  const [row] = await tx
    .insert(calls)
    .values({
      organisationId: input.orgId,
      leadId: input.leadId,
      contactId: input.contactId,
      userId: input.userId,
      direction: 'outbound',
      status: 'queued',
      provider: adapter.key,
      fromNumber: callerId ?? agentNumber,
      toNumber: e164,
      masked: true,
      queueId: input.queueId ?? null,
      queueItemId: input.queueItemId ?? null,
      isInstaCall: !!input.insta,
      startedAt: new Date(),
    })
    .returning({ id: calls.id });
  const callId = row!.id;
  const req = { orgId: input.orgId, callId, agentNumber, customerNumber: e164, callerId, record: settings.record !== false, insta: !!input.insta };
  const res = input.insta ? await adapter.bridge(req) : await adapter.clickToCall(req);
  await tx.update(calls).set({ providerCallId: res.providerCallId, status: res.status }).where(eq(calls.id, callId));
  return { callId, status: res.status, maskedNumber: maskPhone(e164) ?? 'Hidden', provider: adapter.key };
}
