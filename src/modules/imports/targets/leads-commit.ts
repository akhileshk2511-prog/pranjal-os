// Server committer for the leads import. Each row goes through captureLead (dedupe by phone or email, re-engage an
// open lead instead of duplicating it, consent log, routing); new leads then get the requirement columns from the file.
import 'server-only';
import { eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { activities, leadSources, leads, microMarkets } from '@/db/schema';
import { captureLead } from '@/modules/leads/capture';
import type { RowError } from '../types';
import type { LeadImportRow } from './leads-spec';

interface Ctx {
  orgId: string;
  userId: string;
  dryRun: boolean;
}

interface Result {
  created: number;
  updated: number;
  errors: RowError[];
  listingIds: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export async function commitLeads(tx: Tx, rows: { line: number; data: LeadImportRow }[], ctx: Ctx): Promise<Result> {
  const res: Result = { created: 0, updated: 0, errors: [], listingIds: [] };
  const [srcs, mms] = await Promise.all([
    tx.select({ key: leadSources.key, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)),
    tx.select({ id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug }).from(microMarkets).where(isNull(microMarkets.deletedAt)),
  ]);
  const sourceBy = new Map<string, string>();
  for (const s of srcs) {
    sourceBy.set(norm(s.key), s.key);
    sourceBy.set(norm(s.name), s.key);
  }
  const mmBy = new Map<string, string>();
  for (const m of mms) {
    mmBy.set(norm(m.name), m.id);
    mmBy.set(norm(m.slug), m.id);
  }

  const seen = new Set<string>();
  for (const { line, data: r } of rows) {
    const ten = r.phone.slice(-10);
    if (seen.has(ten)) {
      res.errors.push({ row: line, error: `Mobile: ${r.phone} appears more than once in this file` });
      continue;
    }
    seen.add(ten);
    const sourceKey = (r.source && sourceBy.get(norm(r.source))) || 'import';
    const unknownAreas: string[] = [];
    const mmIds: string[] = [];
    for (const part of (r.locality ?? '').split(/[,;/|]/).map((s) => s.trim()).filter(Boolean)) {
      const id = mmBy.get(norm(part));
      if (id) mmIds.push(id);
      else unknownAreas.push(part);
    }
    if (ctx.dryRun) {
      res.created++;
      continue;
    }
    try {
      const cap = await captureLead({
        orgId: ctx.orgId,
        source: sourceKey,
        sourceDetail: r.subSource,
        kind: 'enquiry',
        name: r.name,
        phone: r.phone,
        email: r.email,
        message: r.notes,
        intent: r.intent,
        externalId: r.externalId,
        consentSource: 'import',
        consent: { purposes: ['data_processing', 'transactional'], noticeVersion: 'import-v1', text: 'Imported from a file by a CRM user' },
      });
      if (cap.isNew) {
        const rentish = r.intent === 'rent' || r.intent === 'lease';
        await tx
          .update(leads)
          .set({
            ...(r.bhk != null ? { bhkMin: Math.floor(r.bhk), bhkMax: r.bhk } : {}),
            ...(r.budget != null && !rentish ? { budgetMaxPaise: r.budget } : {}),
            ...(r.rent != null || (r.budget != null && rentish) ? { rentMaxPaise: r.rent ?? r.budget ?? null } : {}),
            ...(r.deposit != null ? { depositMaxPaise: r.deposit } : {}),
            ...(mmIds.length ? { microMarketIds: mmIds } : {}),
            ...(unknownAreas.length ? { localityNotes: unknownAreas.join(', ') } : {}),
            ...(r.subSource ? { subSource: r.subSource } : {}),
            updatedBy: ctx.userId,
          })
          .where(eq(leads.id, cap.leadId));
        res.created++;
      } else {
        res.updated++;
      }
      await tx.insert(activities).values({
        organisationId: ctx.orgId,
        type: 'note',
        subjectType: 'lead',
        subjectId: cap.leadId,
        leadId: cap.leadId,
        contactId: cap.contactId,
        actorUserId: ctx.userId,
        title: cap.isNew ? 'Added from an import' : 'Re-engaged from an import',
        meta: { via: 'import', source: sourceKey, line },
      });
    } catch (err) {
      res.errors.push({ row: line, error: err instanceof Error ? err.message.slice(0, 200) : 'Could not add this lead' });
    }
  }
  return res;
}
