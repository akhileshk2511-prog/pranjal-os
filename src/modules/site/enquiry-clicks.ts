// WhatsApp and Call click-throughs from the public site. A returning visitor (signed lead cookie) gets the
// click on their lead timeline; anyone else is logged anonymously on the listing with their UTM.
import 'server-only';
import { eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { activities, leads } from '@/db/schema';
import { logAnonymousClick } from '@/modules/leads/capture';
import { readLeadCookie, readTouches } from '@/lib/tracking/server';
import { publish, topics } from '@/lib/realtime/server';
import { getSiteOrg } from './org';
import { getPublicListing } from './listing-queries';
import { siteUrl } from './urls';

/** Placeholder until Pranjal confirms one public WhatsApp number (PRD open question 4). Clearly fake. */
export const PLACEHOLDER_WHATSAPP = '+919000000000';

export interface ClickTarget {
  url: string;
}

export async function handleListingClick(code: string, kind: 'whatsapp_click' | 'call_click'): Promise<ClickTarget | null> {
  const [org, listing] = await Promise.all([getSiteOrg(), getPublicListing(code.toUpperCase())]);
  if (!listing) return null;
  const number = (kind === 'whatsapp_click' ? org.whatsapp : org.phone) ?? PLACEHOLDER_WHATSAPP;
  const digits = number.replace(/\D/g, '');

  // Log, but never block the redirect on a logging failure.
  try {
    const leadId = await readLeadCookie();
    const touches = await readTouches();
    if (leadId) {
      await withOrg({ orgId: org.id }, async (tx) => {
        const [l] = await tx.select({ id: leads.id, contactId: leads.contactId, owner: leads.ownerUserId }).from(leads).where(eq(leads.id, leadId)).limit(1);
        if (!l) return;
        await tx.insert(activities).values({
          organisationId: org.id,
          type: kind === 'whatsapp_click' ? 'whatsapp' : 'call',
          subjectType: 'lead',
          subjectId: l.id,
          leadId: l.id,
          contactId: l.contactId,
          listingId: listing.id,
          title: kind === 'whatsapp_click' ? `Clicked WhatsApp on ${listing.code}` : `Tapped Call on ${listing.code}`,
          meta: { source: 'website', kind, listingCode: listing.code, utm: touches.last ?? null },
        });
        await tx.update(leads).set({ lastActivityAt: new Date() }).where(eq(leads.id, l.id));
        await publish(topics.lead(l.id), 'activity.created', { leadId: l.id, kind });
      });
    } else {
      await logAnonymousClick({ orgId: org.id, listingId: listing.id, kind, utm: touches.last });
    }
  } catch (e) {
    console.error('[click] log failed', e);
  }

  if (kind === 'call_click') return { url: `tel:+${digits}` };
  const text = `Hi Pranjal Properties, I am interested in ${listing.code}: ${listing.title}. ${siteUrl(listing.path)}`;
  return { url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}` };
}
