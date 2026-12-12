'use server';
// Staff actions: front desk quick-add, re-visit lookup, attended / left / reassign, kiosk device management.
import { headers } from 'next/headers';
import { and, eq, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { apiKeys, assignmentLog, leads, users, walkIns } from '@/db/schema';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { requestMeta, requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { publish, toastUser, topics } from '@/lib/realtime/server';
import { createDevice, issuePairingCode } from './kiosk-auth';
import { isKioskScopes } from './kiosk-token';
import { lookupVisitor, type VisitorLookup } from './queries';
import { submitWalkIn, walkInInputSchema, type WalkInInput, type WalkInResult } from './submit';

/** Front desk quick-add. Own transactions inside submitWalkIn, so not wrapped in action(). */
export async function deskAddWalkIn(raw: WalkInInput): Promise<ActionResult<WalkInResult>> {
  const session = await requireSession();
  if (!can(session, 'walk_ins', 'create')) return { ok: false, error: 'You do not have permission to add walk-ins' };
  const parsed = walkInInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: 'Please check the highlighted fields', fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]> };
  }
  // Only people who can assign leads (or front desk, whose job it is) may pick an agent.
  const mayPick = session.roleKey === 'front_desk' || can(session, 'leads', 'assign');
  const meta = await requestMeta();
  try {
    const data = await submitWalkIn(
      { orgId: session.orgId, mode: 'front_desk', branchId: session.branchId, actor: { type: 'user', userId: session.userId }, ip: meta.ip, userAgent: meta.userAgent },
      { ...parsed.data, agentUserId: mayPick ? parsed.data.agentUserId : undefined },
    );
    return { ok: true, data };
  } catch (e) {
    console.error('[walkins] desk add failed', e);
    return { ok: false, error: 'Could not save the walk-in. Please try again.' };
  }
}

export const findVisitor = action(
  { module: 'walk_ins', perm: 'view', input: z.object({ phone: z.string().max(20) }) },
  async ({ tx, input }): Promise<VisitorLookup | null> => lookupVisitor(tx, input.phone),
);

async function loadOwned(tx: Tx, session: Session, id: string, scope: string) {
  const [w] = await tx
    .select({ id: walkIns.id, name: walkIns.name, leadId: walkIns.leadId, branchId: walkIns.branchId, assignedUserId: walkIns.assignedUserId, attendedAt: walkIns.attendedAt, leftAt: walkIns.leftAt })
    .from(walkIns)
    .where(and(eq(walkIns.id, id), isNull(walkIns.deletedAt)))
    .limit(1);
  if (!w) throw new ActionError('Walk-in not found');
  if (scope === 'own' && w.assignedUserId !== session.userId) throw new ActionError('This visitor is with another agent');
  if (scope === 'branch' && session.branchId && w.branchId && w.branchId !== session.branchId) throw new ActionError('This visitor is at another branch');
  return w;
}

const idInput = z.object({ id: z.uuid() });

export const markAttended = action({ module: 'walk_ins', perm: 'edit', input: idInput, audit: { action: 'update', entityType: 'walk_ins' } }, async ({ tx, session, input, scope, setAudit }) => {
  const w = await loadOwned(tx, session, input.id, scope);
  await tx.update(walkIns).set({ attendedAt: w.attendedAt ?? new Date(), updatedBy: session.userId }).where(eq(walkIns.id, w.id));
  setAudit({ summary: `Walk-in ${w.name} attended` });
  await publish(topics.org(session.orgId), 'walkin.updated', { id: w.id });
  return { id: w.id };
});

export const markLeft = action({ module: 'walk_ins', perm: 'edit', input: idInput, audit: { action: 'update', entityType: 'walk_ins' } }, async ({ tx, session, input, scope, setAudit }) => {
  const w = await loadOwned(tx, session, input.id, scope);
  const now = new Date();
  await tx.update(walkIns).set({ attendedAt: w.attendedAt ?? now, leftAt: w.leftAt ?? now, updatedBy: session.userId }).where(eq(walkIns.id, w.id));
  setAudit({ summary: `Walk-in ${w.name} left the office` });
  await publish(topics.org(session.orgId), 'walkin.updated', { id: w.id });
  return { id: w.id };
});

export const reassignWalkIn = action(
  { module: 'walk_ins', perm: 'edit', input: z.object({ id: z.uuid(), agentUserId: z.uuid() }), audit: { action: 'update', entityType: 'walk_ins' } },
  async ({ tx, session, input, scope, setAudit }) => {
    if (session.roleKey !== 'front_desk' && !can(session, 'leads', 'assign')) throw new ActionError('Only the front desk or a manager can change the agent');
    const w = await loadOwned(tx, session, input.id, scope === 'own' ? 'branch' : scope);
    const [u] = await tx.select({ id: users.id, name: users.fullName }).from(users).where(and(eq(users.id, input.agentUserId), eq(users.isActive, true), isNull(users.deletedAt))).limit(1);
    if (!u) throw new ActionError('Agent not found');
    if (w.assignedUserId === u.id) return { id: w.id };
    await tx.update(walkIns).set({ assignedUserId: u.id, assignedAt: new Date(), updatedBy: session.userId }).where(eq(walkIns.id, w.id));
    if (w.leadId) {
      await tx.update(leads).set({ ownerUserId: u.id, assignedAt: new Date() }).where(eq(leads.id, w.leadId));
      await tx.insert(assignmentLog).values({ organisationId: session.orgId, leadId: w.leadId, fromUserId: w.assignedUserId, toUserId: u.id, reason: 'walk_in', note: 'Changed at the front desk', createdBy: session.userId });
    }
    setAudit({ summary: `Walk-in ${w.name} handed to ${u.name}` });
    await Promise.allSettled([
      toastUser(u.id, { title: 'Walk-in at front desk', description: `${w.name} is waiting for you`, tone: 'info' }),
      publish(topics.org(session.orgId), 'walkin.updated', { id: w.id }),
    ]);
    return { id: w.id };
  },
);

// ---------- kiosk devices (directors: settings.edit) ----------

async function pairingUrl(code: string): Promise<{ url: string; qr: string }> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  const url = `${proto}://${host}/kiosk/pair?code=${encodeURIComponent(code)}`;
  return { url, qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }) };
}

export interface PairingInfo {
  id: string;
  code: string;
  expiresAt: string;
  url: string;
  qr: string;
}

export const createKioskDevice = action(
  { module: 'settings', perm: 'edit', input: z.object({ name: z.string().trim().min(2, 'Give the device a name, like Reception tablet').max(60), branchId: z.uuid().nullable() }), audit: { action: 'create', entityType: 'kiosk_devices' } },
  async ({ tx, session, input, setAudit }): Promise<PairingInfo> => {
    const d = await createDevice(tx, session.orgId, session.userId, { name: input.name, branchId: input.branchId });
    setAudit({ entityId: d.id, summary: `Added kiosk ${input.name}` });
    return { id: d.id, code: d.code, expiresAt: d.expiresAt.toISOString(), ...(await pairingUrl(d.code)) };
  },
);

async function kioskRow(tx: Tx, id: string) {
  const [k] = await tx.select({ id: apiKeys.id, name: apiKeys.name, scopes: apiKeys.scopes, revokedAt: apiKeys.revokedAt }).from(apiKeys).where(and(eq(apiKeys.id, id), isNull(apiKeys.deletedAt))).limit(1);
  if (!k || !isKioskScopes(k.scopes)) throw new ActionError('Kiosk not found');
  return k;
}

export const newKioskPairingCode = action(
  { module: 'settings', perm: 'edit', input: idInput, audit: { action: 'update', entityType: 'kiosk_devices' } },
  async ({ tx, session, input, setAudit }): Promise<PairingInfo> => {
    const k = await kioskRow(tx, input.id);
    if (k.revokedAt) throw new ActionError('This kiosk was removed. Add it again.');
    const p = await issuePairingCode(tx, session.orgId, k.id);
    setAudit({ entityId: k.id, summary: `New pairing code for kiosk ${k.name}` });
    return { id: k.id, code: p.code, expiresAt: p.expiresAt.toISOString(), ...(await pairingUrl(p.code)) };
  },
);

export const revokeKioskDevice = action(
  { module: 'settings', perm: 'edit', input: idInput, audit: { action: 'delete', entityType: 'kiosk_devices' } },
  async ({ tx, session, input, setAudit }) => {
    const k = await kioskRow(tx, input.id);
    await tx.update(apiKeys).set({ revokedAt: new Date(), updatedBy: session.userId }).where(eq(apiKeys.id, k.id));
    setAudit({ entityId: k.id, summary: `Removed kiosk ${k.name}` });
    return { id: k.id };
  },
);
