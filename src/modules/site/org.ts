// Resolves the organisation whose public website this deployment serves, plus its public facts.
// Single-site today (SITE_ORG_SLUG, default pranjal-properties). Domain mapping arrives with multi-tenant go-live.
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { ownerDb } from '@/db/client';
import { branches, organisations } from '@/db/schema';
import { getSiteSettingsFor } from '@/modules/cms/settings/public';
import { toE164 } from '@/modules/cms/settings/schema';

export interface SiteOrg {
  id: string;
  name: string;
  legalName: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  maharera: { holder: string; number: string } | null;
  established: number | null;
  /** Public phone in E.164, or null until Pranjal confirms one number (open question in PRD). */
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  workingHours: Record<string, [string, string] | null>;
  partners: string[];
}

/** Partner names are text only (no logos without builder consent). Source: Pranjal's own claims, Section 1. */
const PARTNER_NAMES = ['Kanakia', 'Lodha', 'Sunteck', 'Oberoi', 'Kalpataru'];

export async function getSiteOrg(): Promise<SiteOrg> {
  'use cache';
  cacheLife('days');
  cacheTag('site:settings');
  const slug = process.env.SITE_ORG_SLUG ?? 'pranjal-properties';
  // Owner connection: the org is not known yet, so RLS context cannot be set. Reads public facts only.
  const db = ownerDb();
  const [org] = await db.select().from(organisations).where(and(eq(organisations.slug, slug), isNull(organisations.deletedAt))).limit(1);
  if (!org) throw new Error(`Site organisation "${slug}" not found. Run pnpm db:seed or set SITE_ORG_SLUG.`);
  const [branch] = await db
    .select({ address: branches.address, lat: branches.lat, lng: branches.lng, phone: branches.phone })
    .from(branches)
    .where(and(eq(branches.organisationId, org.id), isNull(branches.deletedAt)))
    .orderBy(asc(branches.createdAt))
    .limit(1);
  const s = org.settings as Record<string, unknown>;
  const m = s.maharera as { holder?: string; number?: string } | undefined;
  const claims = s.claims as { established?: number } | undefined;
  // M12 site settings (CMS) win over the org profile when filled in.
  const contact = (await getSiteSettingsFor(org.id)).contact;
  const phone = (contact.phone ? toE164(contact.phone) : undefined) ?? (s.publicPhone as string | undefined) ?? process.env.SITE_PUBLIC_PHONE ?? branch?.phone ?? null;
  return {
    id: org.id,
    name: org.name,
    legalName: org.legalName,
    address: contact.address || ((s.address as string | undefined) ?? branch?.address ?? null),
    lat: branch?.lat ?? null,
    lng: branch?.lng ?? null,
    maharera: m?.holder && m.number ? { holder: m.holder, number: m.number } : org.reraNumber ? { holder: 'Roshan Gupta', number: org.reraNumber } : null,
    established: claims?.established ?? null,
    phone: phone || null,
    whatsapp: (contact.whatsapp ? toE164(contact.whatsapp) : undefined) ?? (s.publicWhatsapp as string | undefined) ?? process.env.SITE_PUBLIC_WHATSAPP ?? phone ?? null,
    email: contact.email || ((s.publicEmail as string | undefined) ?? null),
    workingHours: (s.workingHours as SiteOrg['workingHours'] | undefined) ?? {},
    partners: PARTNER_NAMES,
  };
}

/** Org id only, for queries that run inside withOrg({ orgId }). */
export async function siteOrgId(): Promise<string> {
  return (await getSiteOrg()).id;
}
