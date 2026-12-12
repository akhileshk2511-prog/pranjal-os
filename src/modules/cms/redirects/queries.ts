import 'server-only';
import { asc, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { redirects } from '@/db/schema';

export interface RedirectRow {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  hits: number;
  isActive: boolean;
  isAuto: boolean;
  updatedAt: string;
}

export async function listRedirects(tx: Tx): Promise<RedirectRow[]> {
  const rows = await tx.select().from(redirects).where(isNull(redirects.deletedAt)).orderBy(asc(redirects.fromPath));
  return rows.map((r) => ({ id: r.id, fromPath: r.fromPath, toPath: r.toPath, statusCode: r.statusCode, hits: r.hits, isActive: r.isActive, isAuto: r.isAuto, updatedAt: r.updatedAt.toISOString() }));
}
