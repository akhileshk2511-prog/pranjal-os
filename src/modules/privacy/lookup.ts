'use server';
// Contact search for the privacy request form: name, phone or lead code. Returns masked phones only.
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can, maskPhone } from '@/lib/rbac';

export interface ContactHit {
  id: string;
  name: string;
  phone: string | null;
  leadCode: string | null;
}

export async function findContactsForPrivacy(q: string): Promise<ContactHit[]> {
  const session = await requireSession();
  if (!can(session, 'contacts', 'export')) return [];
  const term = String(q ?? '').trim().slice(0, 60);
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, '');
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = (await tx.execute(sql`
      select c.id, c.full_name, c.primary_phone,
        (select l.code from leads l where l.contact_id = c.id order by l.created_at desc limit 1) as lead_code
      from contacts c
      where c.deleted_at is null and (
        c.full_name ilike ${'%' + term + '%'}
        ${digits.length >= 4 ? sql`or c.phone_normalized like ${'%' + digits.slice(-10)}` : sql``}
        or exists (select 1 from leads l where l.contact_id = c.id and l.code = ${term.toUpperCase()})
      )
      order by c.full_name limit 8`)) as unknown as { id: string; full_name: string; primary_phone: string | null; lead_code: string | null }[];
    return rows.map((r) => ({ id: r.id, name: r.full_name, phone: maskPhone(r.primary_phone), leadCode: r.lead_code }));
  });
}
