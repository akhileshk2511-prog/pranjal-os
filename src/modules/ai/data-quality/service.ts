// Data-quality fixer: finds duplicates, missing fields and badly formatted phones, and offers each as a suggestion a
// person accepts, opens or dismisses. Nothing changes without a click. Dismissed suggestions are remembered.
import 'server-only';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { aiOutputs } from '@/db/schema';
import { normalizePhone } from '@/lib/auth/crypto';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { maskPhone } from '@/lib/format';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { leads } from '@/db/schema';

export type IssueKind = 'duplicate_contact' | 'bad_phone' | 'lead_missing_budget' | 'lead_missing_area' | 'listing_missing_facts' | 'listing_stale';

export interface Issue {
  key: string;
  kind: IssueKind;
  title: string;
  detail: string;
  href: string;
  /** Present when the fix can be applied in one click. */
  fix?: { label: string; value: string };
}

export const ISSUE_LABEL: Record<IssueKind, string> = {
  duplicate_contact: 'Possible duplicates',
  bad_phone: 'Phone numbers to tidy',
  lead_missing_budget: 'Leads with no budget',
  lead_missing_area: 'Leads with no area',
  listing_missing_facts: 'Listings missing facts',
  listing_stale: 'Listings not checked in 45 days',
};

type Row = Record<string, unknown>;
const LIMIT = 50;

async function dismissedKeys(tx: Tx): Promise<Set<string>> {
  const rows = await tx
    .select({ output: aiOutputs.output })
    .from(aiOutputs)
    .where(and(eq(aiOutputs.kind, 'data_quality'), inArray(aiOutputs.status, ['rejected', 'accepted'])));
  return new Set(rows.map((r) => String((r.output as { key?: string }).key ?? '')));
}

export async function findIssuesTx(tx: Tx, session: Session): Promise<Issue[]> {
  const out: Issue[] = [];
  if (can(session, 'contacts', 'view')) {
    const dups = (await tx.execute(sql`
      select c.phone_normalized as phone, array_agg(c.full_name order by c.created_at) as names, array_agg(c.id::text order by c.created_at) as ids
      from contacts c where c.deleted_at is null and c.phone_normalized is not null
      group by c.phone_normalized having count(*) > 1 limit ${LIMIT}`)) as unknown as Row[];
    for (const d of dups) {
      const ids = d.ids as string[];
      out.push({
        key: `dup:${ids.join(',')}`, kind: 'duplicate_contact', title: (d.names as string[]).join(' and '),
        detail: `${ids.length} contacts share ${maskPhone(`+91${String(d.phone)}`)}. Merge them from the lead record.`, href: `/app/leads?q=${encodeURIComponent((d.names as string[])[0] ?? '')}`,
      });
    }
    const bad = (await tx.execute(sql`
      select c.id, c.full_name, c.primary_phone from contacts c
      where c.deleted_at is null and c.primary_phone is not null and c.primary_phone !~ '^\\+91[6-9][0-9]{9}$' limit ${LIMIT}`)) as unknown as Row[];
    for (const b of bad) {
      const raw = String(b.primary_phone);
      const fixed = normalizePhone(raw);
      out.push({
        key: `phone:${b.id}`, kind: 'bad_phone', title: String(b.full_name),
        detail: fixed ? `Saved as "${raw.replace(/\d(?=\d{4})/g, 'X')}". Can be saved as ${maskPhone(fixed)}.` : 'This number does not look like an Indian mobile. Check it with the client.',
        href: `/app/contacts`, ...(fixed && can(session, 'contacts', 'edit') ? { fix: { label: 'Tidy number', value: String(b.id) } } : {}),
      });
    }
  }
  if (can(session, 'leads', 'view')) {
    const open = await tx
      .select({ id: leads.id, code: leads.code, budget: leads.budgetMaxPaise, rent: leads.rentMaxPaise, mm: leads.microMarketIds, intent: leads.intent })
      .from(leads)
      .where(and(leadVisibleWhere(session), inArray(leads.status, ['new', 'open'])))
      .limit(500);
    for (const l of open) {
      if (l.budget == null && l.rent == null && l.intent !== 'sell' && l.intent !== 'let_out') {
        out.push({ key: `budget:${l.id}`, kind: 'lead_missing_budget', title: l.code, detail: 'No budget yet, so matching and scoring are guessing. Ask on the next call.', href: `/app/leads/${l.code}` });
      }
      if (!l.mm?.length) out.push({ key: `area:${l.id}`, kind: 'lead_missing_area', title: l.code, detail: 'No preferred area yet. Matches will be too wide.', href: `/app/leads/${l.code}` });
    }
  }
  if (can(session, 'listings', 'view')) {
    const lst = (await tx.execute(sql`
      select l.code, l.carpet_sqft, l.price_paise, l.rent_paise_monthly, l.photo_ready,
        (l.updated_at < now() - interval '45 days' and coalesce(l.verified_at, l.updated_at) < now() - interval '45 days') as stale
      from listings l where l.deleted_at is null and l.status = 'available'
      order by l.updated_at limit 300`)) as unknown as Row[];
    for (const l of lst) {
      const missing = [l.carpet_sqft == null ? 'carpet area' : '', l.price_paise == null && l.rent_paise_monthly == null ? 'price' : '', !l.photo_ready ? 'photos' : ''].filter(Boolean);
      if (missing.length) out.push({ key: `lfacts:${l.code}`, kind: 'listing_missing_facts', title: String(l.code), detail: `Missing ${missing.join(', ')}.`, href: `/app/listings?q=${l.code}` });
      if (l.stale) out.push({ key: `lstale:${l.code}`, kind: 'listing_stale', title: String(l.code), detail: 'Not updated or verified in 45 days. Call the owner to confirm it is still available.', href: `/app/listings?q=${l.code}` });
    }
  }
  const dismissed = await dismissedKeys(tx);
  return out.filter((i) => !dismissed.has(i.key));
}

export async function findIssues(session: Session): Promise<Issue[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => findIssuesTx(tx, session));
}

export function groupIssues(issues: Issue[]): { kind: IssueKind; label: string; items: Issue[] }[] {
  const order = Object.keys(ISSUE_LABEL) as IssueKind[];
  return order.map((kind) => ({ kind, label: ISSUE_LABEL[kind], items: issues.filter((i) => i.kind === kind) })).filter((g) => g.items.length);
}
