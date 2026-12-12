import 'server-only';
import { and, desc, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { apiKeys } from '@/db/schema';
import type { Session } from '@/lib/auth/types';

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

export async function listApiKeys(session: Session): Promise<ApiKeyRow[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await tx
      .select({
        id: apiKeys.id, name: apiKeys.name, prefix: apiKeys.prefix, scopes: apiKeys.scopes, createdAt: apiKeys.createdAt,
        lastUsedAt: apiKeys.lastUsedAt, expiresAt: apiKeys.expiresAt, revokedAt: apiKeys.revokedAt,
      })
      .from(apiKeys)
      // Kiosk devices live in the same table but are managed under Settings, Kiosk.
      .where(and(isNull(apiKeys.deletedAt), sql`not ('kiosk:walk_ins.create' = any(${apiKeys.scopes}))`))
      .orderBy(desc(apiKeys.createdAt));
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), lastUsedAt: iso(r.lastUsedAt), expiresAt: iso(r.expiresAt), revokedAt: iso(r.revokedAt) }));
  });
}
