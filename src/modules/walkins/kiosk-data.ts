// Data for the kiosk and door QR pages (server only).
import 'server-only';
import { eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { organisations } from '@/db/schema';
import { areaChips, type AreaChip } from './queries';

export async function kioskPageData(orgId: string): Promise<{ orgName: string; areas: AreaChip[] }> {
  return withOrg({ orgId }, async (tx) => {
    const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
    return { orgName: org?.name ?? 'our office', areas: await areaChips(tx, 12) };
  });
}
