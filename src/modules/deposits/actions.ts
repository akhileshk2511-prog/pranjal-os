'use server';
// Deposit ledger actions: post an event (two balanced rows), upload refund proof, share the statement on WhatsApp
// with the tenant and the landlord. Sends go through the shared outbound path (mock unless LIVE_MODE=true).
import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { depositLedgerEntries, leases, media } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { action, ActionError, type ActionResult } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import type { Session } from '@/lib/auth/types';
import { can, scopeFor } from '@/lib/rbac';
import { formatINR } from '@/lib/format';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';
import { recordActivity } from '@/modules/timeline/write';
import { getLease, ledgerGroups, resolveLease } from '@/modules/leases/queries';
import { istInstant } from '@/modules/visits/slots';
import { depositEventInput, shareStatementInput } from './schema';
import { EVENT_LABEL, postings, receiptNo, summarise, validateEvent } from './service';
import { statementText } from './statement';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

async function guardLease(tx: Tx, session: Session, leaseId: string) {
  const ok = await resolveLease(tx, session, leaseId);
  if (!ok) throw new ActionError('Lease not found');
  const [l] = await tx.select().from(leases).where(eq(leases.id, ok.id)).for('update').limit(1);
  if (!l) throw new ActionError('Lease not found');
  return l;
}

// ---------- post an event ----------

export const recordDepositEvent = action(
  { module: 'deposits', perm: 'create', input: depositEventInput, audit: { action: 'create', entityType: 'deposit_ledger_entries' }, tags: ['leases', 'deposits'] },
  async ({ tx, session, input, setAudit }) => {
    const l = await guardLease(tx, session, input.leaseId);
    if (l.status === 'draft' && input.event !== 'received') throw new ActionError('Activate the lease before moving its deposit');
    const groups = await ledgerGroups(tx, l.id);
    const summary = summarise(groups.flatMap((g) => g.lines), l.depositPaise);
    const err = validateEvent(summary, input);
    if (err) throw new ActionError(err, { amountPaise: [err] });
    if (input.proofMediaId) {
      const [m] = await tx.select({ id: media.id }).from(media).where(and(eq(media.id, input.proofMediaId), isNull(media.deletedAt))).limit(1);
      if (!m) throw new ActionError('Proof file not found');
    }
    const [y, mo, d] = input.occurredOn.split('-').map(Number) as [number, number, number];
    const occurredAt = istInstant(y, mo - 1, d, 12);
    if (occurredAt.getTime() > Date.now() + 86_400_000) throw new ActionError('The date cannot be in the future', { occurredOn: ['In the future'] });
    const entryGroupId = randomUUID();
    const rows = postings(input.event, input.amountPaise, input.holder).map((p) => ({
      organisationId: session.orgId,
      createdBy: session.userId,
      leaseId: l.id,
      entryGroupId,
      event: input.event,
      account: p.account,
      side: p.side,
      amountPaise: p.amountPaise,
      occurredAt,
      reference: input.reference || null,
      proofMediaId: input.proofMediaId ?? null,
      note: input.note || null,
    }));
    await tx.insert(depositLedgerEntries).values(rows);
    const receipt = receiptNo(entryGroupId);
    await recordActivity(tx, {
      orgId: session.orgId, type: 'deposit_event', subjectType: 'lease', subjectId: l.id, listingId: l.listingId, actorUserId: session.userId,
      title: `${EVENT_LABEL[input.event]}: ${formatINR(input.amountPaise)}`,
      body: [input.reference ? `Ref ${input.reference}` : null, input.note || null, `Receipt ${receipt}`].filter(Boolean).join('. '),
      meta: { entryGroupId, event: input.event, amountPaise: input.amountPaise, holder: input.holder }, refTable: 'deposit_ledger_entries', refId: entryGroupId,
    });
    setAudit({ entityId: entryGroupId, summary: `${l.code}: ${EVENT_LABEL[input.event]} ${formatINR(input.amountPaise)}` });
    return { entryGroupId, receiptNo: receipt };
  },
);

// ---------- refund proof ----------

const PROOF_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

export async function uploadDepositProof(form: FormData): Promise<ActionResult<{ mediaId: string; filename: string }>> {
  const s = await requireSession();
  if (!can(s, 'deposits', 'create')) return { ok: false, error: 'You cannot record deposit movements' };
  const f = form.get('file');
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: 'Choose a file' };
  if (f.size > 10 * 1024 * 1024) return { ok: false, error: 'Proof files can be up to 10 MB' };
  const mime = f.type || 'application/octet-stream';
  if (!PROOF_TYPES.has(mime)) return { ok: false, error: 'Upload a photo or a PDF' };
  const safe = f.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'proof';
  const key = `deposits/${s.orgId}/${randomUUID()}-${safe}`;
  await storage().put('private-docs', key, Buffer.from(await f.arrayBuffer()), { contentType: mime });
  const [row] = await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) =>
    tx
      .insert(media)
      .values({ organisationId: s.orgId, createdBy: s.userId, kind: mime === 'application/pdf' ? 'document' : 'image', bucket: 'private-docs', storageKey: key, mime, sizeBytes: f.size, originalName: f.name.slice(0, 200), tags: ['deposit_proof'] })
      .returning({ id: media.id }),
  );
  return { ok: true, data: { mediaId: row!.id, filename: f.name } };
}

/** A short-lived link to a proof file on this lease. */
export async function proofUrl(leaseId: string, entryGroupId: string): Promise<string | null> {
  const s = await requireSession();
  if (!can(s, 'deposits', 'view') || !/^[0-9a-f-]{36}$/i.test(leaseId) || !/^[0-9a-f-]{36}$/i.test(entryGroupId)) return null;
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    if (!(await resolveLease(tx, s, leaseId))) return null;
    const [r] = await tx
      .select({ key: media.storageKey })
      .from(depositLedgerEntries)
      .innerJoin(media, eq(media.id, depositLedgerEntries.proofMediaId))
      .where(and(eq(depositLedgerEntries.leaseId, leaseId), eq(depositLedgerEntries.entryGroupId, entryGroupId)))
      .limit(1);
    return r ? storage().url('private-docs', r.key, { expiresInSeconds: 600 }) : null;
  });
}

// ---------- share the statement ----------

export interface ShareResult {
  sent: { name: string; role: 'tenant' | 'landlord'; status: string }[];
  skipped: { name: string; role: 'tenant' | 'landlord'; reason: string }[];
}

export const shareDepositStatement = action(
  { module: 'deposits', perm: 'view', input: shareStatementInput, audit: { action: 'send', entityType: 'leases' }, tags: ['leases'] },
  async ({ tx, session, input, setAudit }): Promise<ShareResult> => {
    if (scopeFor(session, 'leases', 'view') == null) throw new ActionError('You cannot see leases');
    const lease = await getLease(tx, session, input.leaseId);
    if (!lease) throw new ActionError('Lease not found');
    if (!lease.ledger.length) throw new ActionError('Nothing on the deposit ledger yet');
    const proofIds = await tx
      .select({ g: depositLedgerEntries.entryGroupId, key: media.storageKey })
      .from(depositLedgerEntries)
      .innerJoin(media, eq(media.id, depositLedgerEntries.proofMediaId))
      .where(eq(depositLedgerEntries.leaseId, lease.id));
    const proofByGroup = new Map(proofIds.map((p) => [p.g, p.key]));
    const lines = lease.ledger.map((g) => {
      const key = proofByGroup.get(g.entryGroupId);
      const url = key ? storage().url('private-docs', key, { expiresInSeconds: 7 * 86_400 }) : null;
      return { event: g.event, receiptNo: g.receiptNo, amountPaise: g.amountPaise, occurredAt: g.occurredAt, reference: g.reference, note: g.note, proofUrl: url ? (url.startsWith('/') ? `${SITE}${url}` : url) : null };
    });
    const roles = new Set(input.to);
    const targets = lease.parties.filter((p) => (p.role === 'licensee' && p.isPrimary && roles.has('tenant')) || (p.role === 'licensor' && p.isPrimary && roles.has('landlord')));
    if (!targets.length) throw new ActionError('No tenant or landlord on this lease');
    const facts = await loadFacts(tx, 'whatsapp', targets.map((t) => t.contactId));
    const out: ShareResult = { sent: [], skipped: [] };
    const now = new Date();
    for (const t of targets) {
      const role = t.role === 'licensee' ? 'tenant' : 'landlord';
      const f = facts.get(t.contactId);
      const ok = eligibilityOf('whatsapp', 'service', f);
      if (!ok.ok) {
        out.skipped.push({ name: t.name, role, reason: SKIP_LABEL[ok.reason] });
        continue;
      }
      const body = statementText({ firstName: f!.firstName ?? t.name.split(' ')[0] ?? '', orgName: session.orgName, leaseCode: lease.code, place: lease.place, summary: lease.deposit, lines });
      const res = await sendOutbound(tx, { orgId: session.orgId, actorUserId: session.userId, channel: 'whatsapp', contactId: t.contactId, address: f!.address!, body });
      out.sent.push({ name: t.name, role, status: res.status });
      await recordActivity(tx, {
        orgId: session.orgId, type: 'deposit_event', subjectType: 'lease', subjectId: lease.id, listingId: lease.listingId, contactId: t.contactId, actorUserId: session.userId,
        title: `Deposit statement sent to the ${role} on WhatsApp`, body: res.status === 'failed' ? `Not delivered: ${res.error ?? 'provider error'}` : `${t.name}`,
        meta: { channel: 'whatsapp', messageId: res.messageId, status: res.status, role, groups: lease.ledger.length }, refTable: 'messages', refId: res.messageId, occurredAt: now,
      });
    }
    setAudit({ entityId: lease.id, summary: `${lease.code}: deposit statement shared with ${out.sent.map((s) => s.role).join(' and ') || 'nobody'}` });
    return out;
  },
);

