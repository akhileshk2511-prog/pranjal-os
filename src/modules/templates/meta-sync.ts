// Template approval with Meta: submit, pull the current answers, and apply the ones Meta pushes to our webhook.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { messageTemplates } from '@/db/schema';
import { createMetaTemplate, editMetaTemplate, listMetaTemplates } from '@/integrations/whatsapp/meta-admin';
import type { WaTemplateUpdate } from '@/integrations/whatsapp/types';
import type { WaConnection } from '@/modules/whatsapp/connection';
import { approvalFromMeta, metaTemplatePayload, rejectionText, type Approval } from './meta-payload';

type Row = typeof messageTemplates.$inferSelect;

/** Sends the template to Meta. An existing one with the same name and language is updated, since Meta refuses duplicates. */
export async function submitToMeta(conn: WaConnection, t: Row): Promise<{ id: string; approval: Approval }> {
  if (!conn.wabaId) throw new Error('Add the WhatsApp Business Account ID in Settings, WhatsApp first');
  const payload = metaTemplatePayload(t);
  const existing = (await listMetaTemplates(conn.token, conn.wabaId, t.name)).find((x) => x.name === t.name && x.language === t.language);
  if (existing) {
    await editMetaTemplate(conn.token, existing.id, payload.components);
    return { id: existing.id, approval: 'pending' };
  }
  const r = await createMetaTemplate(conn.token, conn.wabaId, payload);
  return { id: r.id, approval: approvalFromMeta(r.status) };
}

/** Pull every template's state from Meta. Returns how many of ours changed and how many Meta has that we do not. */
export async function syncFromMeta(tx: Tx, conn: WaConnection): Promise<{ changed: number; onlyAtMeta: string[] }> {
  if (!conn.wabaId) throw new Error('Add the WhatsApp Business Account ID in Settings, WhatsApp first');
  const theirs = await listMetaTemplates(conn.token, conn.wabaId);
  const ours = await tx.select().from(messageTemplates).where(and(eq(messageTemplates.channel, 'whatsapp'), isNull(messageTemplates.deletedAt)));
  const seen = new Set<string>();
  let changed = 0;
  for (const t of ours) {
    const m = theirs.find((x) => x.id === t.providerTemplateId) ?? theirs.find((x) => x.name === t.name && x.language === t.language);
    if (m) seen.add(m.id);
    // A draft has edits Meta has not seen, so Meta's answer is about older text.
    if (t.approval === 'draft') continue;
    // Marked approved here but unknown to Meta (for example approved while simulated): sending it would fail.
    const approval = m ? approvalFromMeta(m.status) : 'draft';
    const rejectionReason = m && approval === 'rejected' ? rejectionText(m.rejected_reason) : null;
    if (approval === t.approval && rejectionReason === t.rejectionReason && (m?.id ?? null) === t.providerTemplateId) continue;
    await tx.update(messageTemplates).set({ approval, rejectionReason, providerTemplateId: m?.id ?? null }).where(eq(messageTemplates.id, t.id));
    changed++;
  }
  return { changed, onlyAtMeta: theirs.filter((m) => !seen.has(m.id)).map((m) => m.name) };
}

/** Meta's push when it approves, rejects or pauses a template. */
export async function applyTemplateUpdates(orgId: string, updates: WaTemplateUpdate[]): Promise<number> {
  return withOrg({ orgId }, async (tx) => {
    let hits = 0;
    for (const u of updates) {
      const approval = approvalFromMeta(u.status);
      const [t] = await tx
        .select({ id: messageTemplates.id, approval: messageTemplates.approval })
        .from(messageTemplates)
        .where(and(eq(messageTemplates.providerTemplateId, u.templateId), eq(messageTemplates.channel, 'whatsapp'), isNull(messageTemplates.deletedAt)))
        .limit(1);
      if (!t || t.approval === 'draft') continue;
      await tx.update(messageTemplates).set({ approval, rejectionReason: approval === 'rejected' ? (rejectionText(u.reason) ?? 'Meta rejected it without a reason') : null }).where(eq(messageTemplates.id, t.id));
      hits++;
    }
    return hits;
  });
}
