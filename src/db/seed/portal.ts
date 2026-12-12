// M13 lane A seed: owner portal users for every property owner with a listing (fake +91 90000 1XXXX numbers from the
// PMS seed), and about half of the visit feedback marked as shared with the owner so the portal has something to show.
// Tenant, buyer and partner portal users are created on first sign in (see modules/portal/auth/otp.ts).
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;

export async function seedPortal(db: SeedDb, core: CoreSeedResult): Promise<{ ownerPortalUsers: number; sharedFeedback: number }> {
  const orgId = core.orgId;
  const users = (await db.execute(sql`
    insert into portal_users (organisation_id, kind, contact_id, phone, last_login_at)
    select distinct on (c.primary_phone) ${orgId}::uuid, 'owner', c.id, c.primary_phone, null::timestamptz
    from property_owners po
    join contacts c on c.id = po.contact_id and c.deleted_at is null and c.primary_phone is not null
    where po.organisation_id = ${orgId} and po.deleted_at is null
      and exists (select 1 from listings l where l.property_id = po.property_id and l.deleted_at is null)
      and not exists (select 1 from portal_users pu where pu.organisation_id = ${orgId} and pu.phone = c.primary_phone and pu.kind = 'owner' and pu.deleted_at is null)
    order by c.primary_phone, c.created_at
    returning id`)) as unknown as { id: string }[];
  const shared = (await db.execute(sql`
    update visit_feedback f set shared_with_owner = true
    where f.organisation_id = ${orgId} and f.listing_id is not null and f.deleted_at is null
      and (f.liked is not null or f.disliked is not null or f.comments is not null or f.interest_level is not null)
      and ('x' || substr(md5(f.id::text), 1, 2))::bit(8)::int % 2 = 0
    returning f.id`)) as unknown as { id: string }[];
  return { ownerPortalUsers: users.length, sharedFeedback: shared.length };
}
