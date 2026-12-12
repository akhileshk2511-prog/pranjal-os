// Server helpers shared by the page actions and the redirects screen.
import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { redirects } from '@/db/schema';
import { bumpRedirectVersion } from './version';

export { bumpRedirectVersion as bumpRedirects };

/** Adds or repoints a 301 after a live page moves. Removes any rule that would now shadow the new path. */
export async function autoRedirectTx(tx: Tx, orgId: string, userId: string, fromPath: string, toPath: string): Promise<void> {
  await tx.update(redirects).set({ deletedAt: new Date(), updatedBy: userId }).where(and(eq(redirects.fromPath, toPath), isNull(redirects.deletedAt)));
  // Chains collapse: anything that pointed at the old path now points at the new one.
  await tx.update(redirects).set({ toPath, updatedAt: new Date(), updatedBy: userId }).where(and(eq(redirects.toPath, fromPath), isNull(redirects.deletedAt)));
  const [existing] = await tx.select({ id: redirects.id }).from(redirects).where(and(eq(redirects.fromPath, fromPath), isNull(redirects.deletedAt))).limit(1);
  if (existing) {
    await tx.update(redirects).set({ toPath, statusCode: 301, isActive: true, isAuto: true, updatedAt: new Date(), updatedBy: userId }).where(eq(redirects.id, existing.id));
  } else {
    await tx.insert(redirects).values({ organisationId: orgId, fromPath, toPath, statusCode: 301, isAuto: true, createdBy: userId, updatedBy: userId });
  }
}
