// Visit reads. All org-scoped through withOrg (RLS) plus the visits data scope on the agent column.
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { leads } from '@/db/schema';
import { and, eq } from 'drizzle-orm';
import { clientCanChange, orderRoute } from './service';
import { findSlots, istInstant, istParts, slotLabel, type Busy } from './slots';
import type { BookingContext, PublicVisitDTO, RouteDTO, VisitDTO, VisitStatus } from './types';

const ACTIVE = sql`('requested','scheduled','confirmed','checked_in')`;

export async function agentBusy(tx: Tx, agentId: string, from: Date, to: Date, excludeId?: string): Promise<Busy[]> {
  const rows = (await tx.execute<{ s: string; e: string }>(sql`
    select scheduled_start as s, scheduled_end as e from visits
    where agent_user_id = ${agentId} and deleted_at is null and status in ${ACTIVE}
      and scheduled_end > ${from.toISOString()}::timestamptz and scheduled_start < ${to.toISOString()}::timestamptz
      ${excludeId ? sql`and id <> ${excludeId}` : sql``}`)) as unknown as { s: string; e: string }[];
  return rows.map((r) => ({ start: new Date(r.s), end: new Date(r.e) }));
}

function visitScope(session: Session, perm: 'view' | 'edit' = 'view'): SQL {
  return scopeWhere(session, 'visits', perm, sql.raw('v.agent_user_id') as never) ?? sql`true`;
}

type Row = {
  id: string; code: string; type: VisitDTO['type']; status: VisitStatus; s: string; e: string;
  lead_id: string | null; lead_code: string | null; contact_id: string; contact_name: string;
  agent_id: string; agent_name: string; meeting_point: string | null; key_pickup_note: string | null; booked_via: string;
  check_in_at: string | null; check_in_distance_m: number | null; revisit_number: number; has_feedback: boolean;
  listings: VisitDTO['listings'] | null;
};

const toDTO = (r: Row): VisitDTO => ({
  id: r.id,
  code: r.code,
  type: r.type,
  status: r.status,
  start: new Date(r.s).toISOString(),
  end: new Date(r.e).toISOString(),
  lead: r.lead_id ? { id: r.lead_id, code: r.lead_code ?? '' } : null,
  contact: { id: r.contact_id, name: r.contact_name },
  agent: { id: r.agent_id, name: r.agent_name },
  meetingPoint: r.meeting_point,
  keyPickupNote: r.key_pickup_note,
  bookedVia: r.booked_via,
  checkInAt: r.check_in_at ? new Date(r.check_in_at).toISOString() : null,
  checkInDistanceM: r.check_in_distance_m,
  revisitNumber: r.revisit_number,
  hasFeedback: r.has_feedback,
  started: new Date(r.s).getTime() <= Date.now(),
  listings: (r.listings ?? []).map((l) => ({ ...l, lat: l.lat == null ? null : Number(l.lat), lng: l.lng == null ? null : Number(l.lng) })),
});

export async function selectVisits(tx: Tx, where: SQL, limit = 300): Promise<VisitDTO[]> {
  const rows = (await tx.execute<Row>(sql`
    select v.id, v.code, v.type, v.status, v.scheduled_start as s, v.scheduled_end as e,
      v.lead_id, l.code as lead_code, v.contact_id, c.full_name as contact_name,
      v.agent_user_id as agent_id, u.full_name as agent_name, v.meeting_point, v.key_pickup_note, v.booked_via,
      v.check_in_at, v.check_in_distance_m, v.revisit_number,
      exists (select 1 from visit_feedback f where f.visit_id = v.id and f.deleted_at is null) as has_feedback,
      (select json_agg(json_build_object(
          'id', vl.id, 'listingId', vl.listing_id, 'code', li.code, 'title', li.title,
          'subtitle', concat_ws(', ', b.name, mm.name), 'lat', li.lat, 'lng', li.lng, 'status', vl.status, 'sequence', vl.sequence
        ) order by vl.sequence)
       from visit_listings vl left join listings li on li.id = vl.listing_id
       left join buildings b on b.id = li.building_id left join micro_markets mm on mm.id = li.micro_market_id
       where vl.visit_id = v.id and vl.deleted_at is null) as listings
    from visits v
    join contacts c on c.id = v.contact_id
    join users u on u.id = v.agent_user_id
    left join leads l on l.id = v.lead_id
    where v.deleted_at is null and ${where}
    order by v.scheduled_start
    limit ${limit}`)) as unknown as Row[];
  return rows.map(toDTO);
}

export async function listVisits(session: Session, o: { from: Date; to: Date; who: 'mine' | 'team' }): Promise<VisitDTO[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    selectVisits(
      tx,
      sql`v.scheduled_start >= ${o.from.toISOString()}::timestamptz and v.scheduled_start < ${o.to.toISOString()}::timestamptz
        and ${o.who === 'mine' ? sql`v.agent_user_id = ${session.userId}` : visitScope(session)}`,
    ),
  );
}

export async function getVisit(tx: Tx, session: Session, id: string, perm: 'view' | 'edit' = 'view'): Promise<VisitDTO | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const [v] = await selectVisits(tx, sql`${isUuid ? sql`v.id = ${id}` : sql`v.code = ${id.toUpperCase()}`} and ${visitScope(session, perm)}`, 1);
  return v ?? null;
}

export async function leadVisits(tx: Tx, session: Session, leadId: string): Promise<VisitDTO[]> {
  return selectVisits(tx, sql`v.lead_id = ${leadId} and ${visitScope(session)}`, 50);
}

/** Everything the booking dialog needs in one round trip: lead, agent, free slots, suggested listings. */
export async function bookingContext(
  tx: Tx,
  session: Session,
  leadId: string,
  opts: { agentId?: string; listingId?: string; now?: Date } = {},
): Promise<BookingContext | null> {
  const now = opts.now ?? new Date();
  const forced = opts.listingId && /^[0-9a-f-]{36}$/i.test(opts.listingId) ? opts.listingId : null;
  const [lead] = await tx
    .select({
      id: leads.id,
      code: leads.code,
      contactId: leads.contactId,
      owner: leads.ownerUserId,
      name: sql<string>`(select full_name from contacts where id = ${leads.contactId})`,
      dnc: sql<boolean>`(select do_not_contact from contacts where id = ${leads.contactId})`,
    })
    .from(leads)
    .where(and(eq(leads.id, leadId), leadVisibleWhere(session, 'view')))
    .limit(1);
  if (!lead) return null;
  const agentId = opts.agentId ?? lead.owner ?? session.userId;
  const [agents, listings, busy] = await Promise.all([
    tx.execute<{ id: string; name: string }>(sql`
      select u.id, u.full_name as name from users u join roles r on r.id = u.role_id
      where u.deleted_at is null and u.is_active and (u.id = ${agentId} or r.key in ('agent','sales_manager','director'))
      order by (u.id = ${agentId}) desc, u.full_name limit 40`),
    tx.execute<{ id: string; code: string; title: string; subtitle: string | null; score: number | null; price: string | null; rent: string | null; pre: boolean }>(sql`
      with m as (
        select listing_id, score from matches where lead_id = ${lead.id} and listing_id is not null and deleted_at is null
          and status not in ('rejected','dismissed') order by score desc limit 6
      ), e as (
        select distinct on (listing_id) listing_id from lead_enquiries where lead_id = ${lead.id} and listing_id is not null order by listing_id
      )
      select li.id, li.code, li.title, concat_ws(', ', b.name, mm.name) as subtitle, m.score,
        li.price_paise as price, li.rent_paise_monthly as rent,
        (e.listing_id is not null or li.id = ${forced}::uuid) as pre
      from listings li
      left join m on m.listing_id = li.id left join e on e.listing_id = li.id
      left join buildings b on b.id = li.building_id left join micro_markets mm on mm.id = li.micro_market_id
      where (m.listing_id is not null or e.listing_id is not null or li.id = ${forced}::uuid) and li.deleted_at is null
        and (li.status in ('available','on_hold','under_offer') or li.id = ${forced}::uuid)
      order by pre desc, m.score desc nulls last limit 8`),
    agentBusy(tx, agentId, now, new Date(now.getTime() + 8 * 86_400_000)),
  ]);
  const agentRows = agents as unknown as { id: string; name: string }[];
  const listRows = listings as unknown as { id: string; code: string; title: string; subtitle: string | null; score: number | null; price: string | null; rent: string | null; pre: boolean }[];
  const pre = forced && listRows.some((l) => l.id === forced) ? [forced] : listRows.filter((l) => l.pre).map((l) => l.id);
  const preselected = (pre.length ? pre : listRows.slice(0, 2).map((l) => l.id)).slice(0, 3);
  return {
    lead: { id: lead.id, code: lead.code, name: lead.name, contactId: lead.contactId, doNotContact: !!lead.dnc },
    agent: agentRows.find((a) => a.id === agentId) ?? { id: agentId, name: 'Agent' },
    agents: agentRows,
    slots: findSlots({ now, busy, limit: 6 }),
    listings: listRows.map((l) => ({ id: l.id, code: l.code, title: l.title, subtitle: l.subtitle, score: l.score, pricePaise: l.price == null ? null : Number(l.price), rentPaise: l.rent == null ? null : Number(l.rent) })),
    preselected,
  };
}

/** IST day bounds for a YYYY-MM-DD date. */
export function istDayBounds(date: string): { from: Date; to: Date } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { from: istInstant(y, m - 1, d, 0), to: istInstant(y, m - 1, d + 1, 0) };
}

export function istToday(now = new Date()): string {
  const p = istParts(now);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Office: Pranjal Properties, Veera Desai Road, Andheri West (approximate, for route start). */
export const OFFICE = { lat: 19.1364, lng: 72.8296 };

export async function dayRoute(session: Session, date: string, agentId: string): Promise<RouteDTO> {
  const { from, to } = istDayBounds(date);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const visits = await selectVisits(
      tx,
      sql`v.agent_user_id = ${agentId} and v.status not in ('cancelled','rescheduled')
        and v.scheduled_start >= ${from.toISOString()}::timestamptz and v.scheduled_start < ${to.toISOString()}::timestamptz and ${visitScope(session)}`,
    );
    const [agent] = (await tx.execute<{ id: string; name: string }>(sql`select id, full_name as name from users where id = ${agentId}`)) as unknown as { id: string; name: string }[];
    const r = orderRoute(
      visits.map((v) => {
        const first = v.listings.find((l) => l.lat != null && l.lng != null);
        return { id: v.id, start: new Date(v.start), lat: first?.lat ?? null, lng: first?.lng ?? null };
      }),
      OFFICE,
    );
    const byId = new Map(visits.map((v) => [v.id, v]));
    return {
      date,
      agent: agent ?? { id: agentId, name: '' },
      stops: r.stops.map((s) => ({ ...byId.get(s.id)!, order: s.order, legM: s.distanceM, legMinutes: s.etaMinutes, tight: r.tight.includes(s.id) })),
      totalM: r.totalM,
    };
  });
}

/** Public view for /v/{token}. No session: looks the token up across orgs, then reads inside that org. */
export async function publicVisit(token: string, now = new Date()): Promise<(PublicVisitDTO & { id: string; orgId: string }) | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [hit] = (await ownerDb().execute<{ id: string; organisation_id: string }>(
    sql`select id, organisation_id from visits where reschedule_token = ${token} and deleted_at is null limit 1`,
  )) as unknown as { id: string; organisation_id: string }[];
  if (!hit) return null;
  return withOrg({ orgId: hit.organisation_id }, async (tx) => {
    const [v] = await selectVisits(tx, sql`v.id = ${hit.id}`, 1);
    if (!v) return null;
    const start = new Date(v.start);
    const canChange = clientCanChange(v.status, start, now);
    const busy = canChange ? await agentBusy(tx, v.agent.id, now, new Date(now.getTime() + 8 * 86_400_000), v.id) : [];
    const places = (v.listings ?? []).map((l) => ({ title: l.title ?? 'Property', area: l.subtitle }));
    return {
      id: v.id,
      orgId: hit.organisation_id,
      code: v.code,
      status: v.status,
      start: v.start,
      end: v.end,
      label: slotLabel(start, now),
      clientFirstName: v.contact.name.split(' ')[0] ?? '',
      agentName: v.agent.name,
      places,
      meetingPoint: v.meetingPoint,
      canChange,
      slots: canChange ? findSlots({ now, busy, limit: 6, minNoticeMin: 180 }) : [],
    };
  });
}

/** Leads matched to a listing, for booking a visit from the listing panel. */
export async function listingVisitLeads(tx: Tx, session: Session, listingId: string): Promise<{ id: string; code: string; name: string; score: number | null }[]> {
  const rows = await tx
    .select({ id: leads.id, code: leads.code, name: sql<string>`(select full_name from contacts where id = ${leads.contactId})`, score: sql<number | null>`m.score` })
    .from(leads)
    .innerJoin(sql`matches m`, sql`m.lead_id = ${leads.id} and m.listing_id = ${listingId} and m.deleted_at is null and m.status not in ('rejected','dismissed')`)
    .where(and(leadVisibleWhere(session, 'view'), sql`${leads.status} in ('new','open')`))
    .orderBy(sql`m.score desc`)
    .limit(10);
  return rows;
}
