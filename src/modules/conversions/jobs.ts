// Worker and after() side of offline conversions.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { enqueue } from '@/lib/jobs';
import { deliverConversion, recordConversions, type TrackInput } from './service';

/** Record the event rows and queue delivery. Called from after() in the visit and booking actions. */
export async function trackConversion(orgId: string, input: TrackInput): Promise<string[]> {
  const r = await withOrg({ orgId }, (tx) => recordConversions(tx, orgId, input));
  for (const id of r.pending) await enqueue('ads.conversion', { orgId, conversionEventId: id }, { singletonKey: `conv:${id}`, retryLimit: 5, retryDelay: 30 });
  return r.pending;
}

export async function runConversionDelivery(orgId: string, id: string): Promise<void> {
  const r = await withOrg({ orgId }, (tx) => deliverConversion(tx, id));
  if (r === 'failed') throw new Error(`Conversion ${id} failed; pg-boss will retry`);
}

/** Booking confirmed: value is the agreement value; skipped for bookings without a lead. */
export async function trackBookingConversion(orgId: string, bookingId: string): Promise<string[]> {
  const b = await withOrg({ orgId }, async (tx) => {
    const r = (await tx.execute(sql`select lead_id as "leadId", agreement_value_paise::float8 as value from bookings where id = ${bookingId}`)) as unknown as { leadId: string | null; value: number | null }[];
    return r[0];
  });
  if (!b?.leadId) return [];
  return trackConversion(orgId, { event: 'booking_confirmed', leadId: b.leadId, refId: bookingId, valuePaise: b.value });
}
