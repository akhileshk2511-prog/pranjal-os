// Owner portal reads. Each read runs in the org's RLS context and is limited to properties the signed-in owner
// owns (property_owners) or has a mandate on. Prospects are masked: first name and initial only, never a number.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { summarise, type DepositSummary } from '@/modules/deposits/service';
import { ledgerGroups } from '@/modules/leases/queries';
import type { LedgerGroup } from '@/modules/leases/types';
import { withPortal, type PortalSession } from '../auth';
import { listingPath } from '@/modules/site/urls';
import { maskName } from './format';

const n = (v: unknown): number => (v == null ? 0 : Number(v));
const nn = (v: unknown): number | null => (v == null ? null : Number(v));

/** Property ids this contact owns or has a mandate on. */
export function ownedProperties(contactId: string): SQL {
  return sql`(select po.property_id from property_owners po where po.contact_id = ${contactId} and po.deleted_at is null
    union select m.property_id from mandates m where m.owner_contact_id = ${contactId} and m.deleted_at is null)`;
}

export interface OwnerListing {
  id: string;
  code: string;
  slug: string;
  title: string;
  listingType: string;
  status: string;
  isPublished: boolean;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  views: number;
  enquiries: number;
  visits: number;
  shares: number;
  enquiries7d: number;
  upcomingVisits: number;
  openOffers: number;
  place: string | null;
  publishedAt: string | null;
  /** Public page, when live on the website. */
  href: string | null;
}

export interface OwnerHome {
  listings: OwnerListing[];
  totals: { views: number; enquiries: number; visits: number; enquiries7d: number; upcomingVisits: number; openOffers: number };
  leases: number;
}

async function listingsOf(tx: Tx, contactId: string, where: SQL = sql`true`): Promise<OwnerListing[]> {
  const rows = (await tx.execute(sql`
    select l.id, l.code, l.slug, l.title, l.listing_type, l.status, l.is_published, l.price_paise, l.rent_paise_monthly,
      l.view_count, l.enquiry_count, l.visit_count, l.share_count, l.published_at, coalesce(b.name, mm.name) as place, l.property_type, mm.slug as locality_slug,
      (select count(*) from lead_enquiries e where e.listing_id = l.id and e.received_at > now() - interval '7 days') as enq7,
      (select count(*) from visit_listings vl join visits v on v.id = vl.visit_id
        where vl.listing_id = l.id and vl.deleted_at is null and v.deleted_at is null and v.status in ('requested','scheduled','confirmed') and v.scheduled_start >= now()) as upcoming,
      (select count(*) from offers o join deals d on d.id = o.deal_id
        where d.listing_id = l.id and d.deleted_at is null and o.deleted_at is null and o.status in ('made','countered')) as open_offers
    from listings l
    left join buildings b on b.id = l.building_id
    left join micro_markets mm on mm.id = l.micro_market_id
    where l.deleted_at is null and l.property_id in ${ownedProperties(contactId)} and ${where}
    order by (l.status = 'available') desc, l.published_at desc nulls last, l.code
    limit 100`)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id), code: String(r.code), slug: String(r.slug), title: String(r.title), listingType: String(r.listing_type), status: String(r.status),
    isPublished: !!r.is_published, pricePaise: nn(r.price_paise), rentPaiseMonthly: nn(r.rent_paise_monthly),
    views: n(r.view_count), enquiries: n(r.enquiry_count), visits: n(r.visit_count), shares: n(r.share_count),
    enquiries7d: n(r.enq7), upcomingVisits: n(r.upcoming), openOffers: n(r.open_offers), place: (r.place as string | null) ?? null,
    publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null,
    href: r.is_published && r.status === 'available' && r.locality_slug ? listingPath({ propertyType: String(r.property_type), localitySlug: String(r.locality_slug), slug: String(r.slug) }) : null,
  }));
}

export async function getOwnerHome(s: PortalSession): Promise<OwnerHome> {
  return withPortal(s, async (tx) => {
    const listings = await listingsOf(tx, s.contactId);
    const [lc] = (await tx.execute(sql`
      select count(distinct lp.lease_id) as c from lease_parties lp join leases ls on ls.id = lp.lease_id
      where lp.contact_id = ${s.contactId} and lp.role = 'licensor' and lp.deleted_at is null and ls.deleted_at is null and ls.status <> 'draft'`)) as unknown as { c: unknown }[];
    const totals = listings.reduce(
      (a, l) => ({ views: a.views + l.views, enquiries: a.enquiries + l.enquiries, visits: a.visits + l.visits, enquiries7d: a.enquiries7d + l.enquiries7d, upcomingVisits: a.upcomingVisits + l.upcomingVisits, openOffers: a.openOffers + l.openOffers }),
      { views: 0, enquiries: 0, visits: 0, enquiries7d: 0, upcomingVisits: 0, openOffers: 0 },
    );
    return { listings, totals, leases: n(lc?.c) };
  });
}

export interface OwnerEnquiry {
  id: string;
  at: string;
  who: string;
  source: string;
  message: string | null;
}
export interface OwnerVisit {
  id: string;
  code: string;
  at: string;
  status: string;
  who: string;
  agent: string;
  feedback: { interest: number | null; liked: string | null; disliked: string | null; budget: string | null; comments: string | null }[];
}
export interface OwnerOffer {
  id: string;
  dealCode: string;
  at: string;
  amountPaise: number;
  madeBy: string;
  status: string;
  terms: string | null;
  validUntil: string | null;
}
export interface OwnerListingDetail {
  listing: OwnerListing;
  agent: { name: string } | null;
  enquiries: OwnerEnquiry[];
  visits: OwnerVisit[];
  offers: OwnerOffer[];
  priceChanges: { at: string; fromPaise: number | null; toPaise: number | null }[];
}

export async function getOwnerListing(s: PortalSession, code: string): Promise<OwnerListingDetail | null> {
  if (!/^[A-Z0-9-]{3,24}$/i.test(code)) return null;
  return withPortal(s, async (tx) => {
    const [listing] = await listingsOf(tx, s.contactId, sql`l.code = ${code.toUpperCase()}`);
    if (!listing) return null;
    const [agentRow] = (await tx.execute(sql`select u.full_name from listings l join users u on u.id = l.agent_user_id where l.id = ${listing.id}`)) as unknown as { full_name: string }[];
    const enq = (await tx.execute(sql`
      select e.id, e.received_at, c.full_name, ls.name as source, e.message
      from lead_enquiries e
      left join contacts c on c.id = e.contact_id
      left join lead_sources ls on ls.id = e.source_id
      where e.listing_id = ${listing.id} and not e.is_duplicate
      order by e.received_at desc limit 50`)) as unknown as Record<string, unknown>[];
    const vis = (await tx.execute(sql`
      select v.id, v.code, v.scheduled_start, v.status, c.full_name, u.full_name as agent
      from visit_listings vl join visits v on v.id = vl.visit_id
      join contacts c on c.id = v.contact_id
      join users u on u.id = v.agent_user_id
      where vl.listing_id = ${listing.id} and vl.deleted_at is null and v.deleted_at is null
      order by v.scheduled_start desc limit 50`)) as unknown as Record<string, unknown>[];
    const visitIds = vis.map((v) => String(v.id));
    const fb = visitIds.length
      ? ((await tx.execute(sql`
          select f.visit_id, f.interest_level, f.liked, f.disliked, f.budget_reaction, f.comments
          from visit_feedback f
          where f.visit_id = any(${`{${visitIds.join(',')}}`}::uuid[]) and f.deleted_at is null
            and (f.listing_id = ${listing.id} or f.listing_id is null) and (f.shared_with_owner or f.submitted_by = 'owner')
          order by f.created_at`)) as unknown as Record<string, unknown>[])
      : [];
    const offers = (await tx.execute(sql`
      select o.id, d.code as deal_code, o.created_at, o.amount_paise, o.made_by, o.status, o.terms, o.valid_until
      from offers o join deals d on d.id = o.deal_id
      where d.listing_id = ${listing.id} and d.deleted_at is null and o.deleted_at is null
      order by o.created_at desc limit 30`)) as unknown as Record<string, unknown>[];
    const prices = (await tx.execute(sql`
      select ph.created_at, ph.old_paise, ph.new_paise from price_history ph
      where ph.listing_id = ${listing.id} order by ph.created_at desc limit 10`)) as unknown as Record<string, unknown>[];
    return {
      listing,
      agent: agentRow ? { name: agentRow.full_name } : null,
      enquiries: enq.map((e) => ({ id: String(e.id), at: new Date(e.received_at as string).toISOString(), who: maskName(e.full_name as string | null), source: (e.source as string | null) ?? 'Enquiry', message: null })),
      visits: vis.map((v) => ({
        id: String(v.id), code: String(v.code), at: new Date(v.scheduled_start as string).toISOString(), status: String(v.status), who: maskName(v.full_name as string), agent: String(v.agent),
        feedback: fb.filter((f) => f.visit_id === v.id).map((f) => ({ interest: nn(f.interest_level), liked: (f.liked as string | null) ?? null, disliked: (f.disliked as string | null) ?? null, budget: (f.budget_reaction as string | null) ?? null, comments: (f.comments as string | null) ?? null })),
      })),
      offers: offers.map((o) => ({
        id: String(o.id), dealCode: String(o.deal_code), at: new Date(o.created_at as string).toISOString(), amountPaise: n(o.amount_paise), madeBy: String(o.made_by), status: String(o.status),
        terms: (o.terms as string | null) ?? null, validUntil: o.valid_until ? new Date(o.valid_until as string).toISOString() : null,
      })),
      priceChanges: prices.map((p) => ({ at: new Date(p.created_at as string).toISOString(), fromPaise: nn(p.old_paise), toPaise: nn(p.new_paise) })),
    };
  });
}

export interface OwnerLease {
  id: string;
  code: string;
  place: string | null;
  status: string;
  renewalStatus: string;
  startDate: string;
  endDate: string;
  rentPaiseMonthly: number;
  depositPaise: number;
  tenants: string[];
  schedule: { dueDate: string; amountPaise: number; paidPaise: number; status: string }[];
  deposit: DepositSummary;
  ledger: Pick<LedgerGroup, 'entryGroupId' | 'receiptNo' | 'event' | 'amountPaise' | 'occurredAt' | 'reference' | 'hasProof'>[];
}

export async function getOwnerLeases(s: PortalSession): Promise<OwnerLease[]> {
  return withPortal(s, async (tx) => {
    const rows = (await tx.execute(sql`
      select ls.id, ls.code, ls.status, ls.renewal_status, ls.start_date::text as start_date, ls.end_date::text as end_date, ls.rent_paise_monthly, ls.deposit_paise,
        coalesce(b.name, l.title) as place,
        (select array_agg(c.full_name order by lp2.is_primary desc) from lease_parties lp2 join contacts c on c.id = lp2.contact_id
          where lp2.lease_id = ls.id and lp2.role = 'licensee' and lp2.deleted_at is null) as tenants
      from leases ls
      join lease_parties lp on lp.lease_id = ls.id and lp.contact_id = ${s.contactId} and lp.role = 'licensor' and lp.deleted_at is null
      join properties p on p.id = ls.property_id
      left join buildings b on b.id = p.building_id
      left join listings l on l.id = ls.listing_id
      where ls.deleted_at is null and ls.status <> 'draft'
      order by (ls.status in ('active','notice_period')) desc, ls.end_date desc
      limit 20`)) as unknown as Record<string, unknown>[];
    const out: OwnerLease[] = [];
    for (const r of rows) {
      const id = String(r.id);
      const sched = (await tx.execute(sql`
        (select due_date::text as due_date, amount_paise, paid_paise, status from rent_schedules where lease_id = ${id} and deleted_at is null and due_date < current_date order by due_date desc limit 3)
        union all
        (select due_date::text, amount_paise, paid_paise, status from rent_schedules where lease_id = ${id} and deleted_at is null and due_date >= current_date order by due_date limit 3)
        order by due_date`)) as unknown as Record<string, unknown>[];
      const groups = await ledgerGroups(tx, id);
      out.push({
        id, code: String(r.code), place: (r.place as string | null) ?? null, status: String(r.status), renewalStatus: String(r.renewal_status),
        startDate: String(r.start_date), endDate: String(r.end_date), rentPaiseMonthly: n(r.rent_paise_monthly), depositPaise: n(r.deposit_paise),
        tenants: ((r.tenants as string[] | null) ?? []).filter(Boolean),
        schedule: sched.map((x) => ({ dueDate: String(x.due_date), amountPaise: n(x.amount_paise), paidPaise: n(x.paid_paise), status: String(x.status) })),
        deposit: summarise(groups.flatMap((g) => g.lines), n(r.deposit_paise)),
        ledger: groups.map((g) => ({ entryGroupId: g.entryGroupId, receiptNo: g.receiptNo, event: g.event, amountPaise: g.amountPaise, occurredAt: g.occurredAt, reference: g.reference, hasProof: g.hasProof })),
      });
    }
    return out;
  });
}
