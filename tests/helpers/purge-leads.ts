// Test cleanup: delete test leads and every row that points at them. Background work (automations, matching,
// messaging) can attach rows to a new lead after a test's own bookkeeping, so a fixed list of tables goes stale.
// Finds the referencing tables from the catalogue and retries in passes until the leads are gone.
import type postgres from 'postgres';

export async function purgeLeads(owner: postgres.Sql, leadIds: string[]): Promise<void> {
  if (!leadIds.length) return;
  const refs = await owner<{ tbl: string; col: string }[]>`
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.confrelid = 'leads'::regclass and c.contype = 'f'`;
  // Rows that hang off those rows (messages on a conversation, recordings on a call, transcripts on a recording).
  const second = [
    `delete from messages where conversation_id in (select id from conversations where lead_id = any($1::uuid[]))`,
    `delete from transcripts where recording_id in (select r.id from call_recordings r join calls c on c.id = r.call_id where c.lead_id = any($1::uuid[]))`,
    `delete from call_recordings where call_id in (select id from calls where lead_id = any($1::uuid[]))`,
    `delete from activities where lead_id = any($1::uuid[])`,
    `delete from taggings where entity_id = any($1::uuid[])`,
  ];
  for (let pass = 0; pass < 4; pass++) {
    for (const q of second) await owner.unsafe(q, [leadIds]).catch(() => {});
    for (const r of refs) {
      if (r.tbl === 'units') await owner.unsafe(`update units set hold_lead_id = null where hold_lead_id = any($1::uuid[])`, [leadIds]).catch(() => {});
      else await owner.unsafe(`delete from ${r.tbl} where ${r.col} = any($1::uuid[])`, [leadIds]).catch(() => {});
    }
    try {
      await owner`delete from leads where id = any(${leadIds}::uuid[])`;
      return;
    } catch (e) {
      if (pass === 3) throw e;
    }
  }
}
