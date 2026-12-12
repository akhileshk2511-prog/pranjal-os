// Human codes for money records: BK-1001 bookings, DM-1001 demands, RC-1001 receipts, PP/26-27/0001 invoices.
// Per-org counters serialised with an advisory lock inside the caller's transaction.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { financialYear } from '@/modules/payments/money';

const TABLES = { BK: 'bookings', DM: 'demands', RC: 'receipts' } as const;

export async function nextCode(tx: Tx, prefix: keyof typeof TABLES): Promise<string> {
  const table = TABLES[prefix];
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ${`:${table}_code`}))`);
  const rows = (await tx.execute<{ n: number | null }>(
    sql`select max((substring(code from ${`^${prefix}-([0-9]+)$`}))::int) as n from ${sql.identifier(table)}`,
  )) as unknown as { n: number | null }[];
  return `${prefix}-${Math.max(1000, Number(rows[0]?.n ?? 0)) + 1}`;
}

/** GST invoice series restarts each financial year: PP/26-27/0001. */
export async function nextInvoiceCode(tx: Tx, issueDate: string, series = 'PP'): Promise<string> {
  const fy = financialYear(issueDate);
  const prefix = `${series}/${fy}/`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ':invoice_code'))`);
  const rows = (await tx.execute<{ n: number | null }>(
    sql`select max((substring(code from ${`^${series}/${fy}/([0-9]+)$`}))::int) as n from invoices`,
  )) as unknown as { n: number | null }[];
  return `${prefix}${String(Number(rows[0]?.n ?? 0) + 1).padStart(4, '0')}`;
}
