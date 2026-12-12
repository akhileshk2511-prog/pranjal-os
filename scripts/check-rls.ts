// pnpm check:rls: fails when a tenant table is missing RLS or an org-scoped policy, or app_user can bypass RLS.
import 'dotenv/config';
import postgres from 'postgres';
import { auditRls } from '../src/lib/security/rls-audit';

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
try {
  const { checked, problems } = await auditRls(sql);
  if (problems.length) {
    for (const p of problems) console.error(`RLS: ${p.table}: ${p.problem}`);
    console.error(`${problems.length} problem(s) in ${checked} tenant tables. Run pnpm db:rls after adding tables.`);
    process.exitCode = 1;
  } else {
    console.log(`RLS ok: ${checked} tenant tables isolated by organisation`);
  }
} finally {
  await sql.end();
}
