'use server';
// Import server actions: upload + preview, start (dry run or real), status.
import { after } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { imports } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { enqueue } from '@/lib/jobs';
import { topics } from '@/lib/realtime/server';
import { ImportFileError, MAX_BYTES, parseFile, suggestMapping, missingRequired } from './parse';
import { DRY_RUN_FLAG, FILE_FLAG, NAME_FLAG, storeImportFile } from './server';
import { IMPORT_SPECS, specFor, type ImportEntity } from './specs';
import type { ImportProgress, Mapping } from './types';

export interface ImportPreview {
  importId: string;
  fileName: string;
  headers: string[];
  sample: string[][];
  sampleLines: number[];
  totalRows: number;
  suggested: Mapping;
  topic: string;
}

const entities = Object.keys(IMPORT_SPECS) as [ImportEntity, ...ImportEntity[]];

function previewFor(entity: ImportEntity) {
  const spec = specFor(entity);
  return action(
    {
      module: spec.module,
      perm: 'import',
      input: z.object({ entity: z.literal(entity), file: z.instanceof(File) }),
      audit: { action: 'import', entityType: 'imports' },
    },
    async ({ tx, session, input, setAudit }): Promise<ImportPreview> => {
      const f = input.file;
      if (f.size === 0) throw new ActionError('The file is empty.');
      if (f.size > MAX_BYTES) throw new ActionError('Files up to 10 MB can be imported. Split larger files.');
      const buf = await f.arrayBuffer();
      let sheet;
      try {
        sheet = await parseFile(f.name, buf);
      } catch (e) {
        if (e instanceof ImportFileError) throw new ActionError(e.message);
        throw new ActionError('This file could not be read. Check it opens in Excel, then try again.');
      }
      if (sheet.rows.length === 0) throw new ActionError('No data rows found under the header row.');
      const [row] = await tx
        .insert(imports)
        .values({ organisationId: session.orgId, entity, status: 'pending', totalRows: sheet.rows.length, createdBy: session.userId, updatedBy: session.userId })
        .returning({ id: imports.id });
      const key = await storeImportFile(session.orgId, row!.id, f.name, Buffer.from(buf));
      await tx.update(imports).set({ mapping: { [FILE_FLAG]: key, [NAME_FLAG]: f.name } }).where(eq(imports.id, row!.id));
      setAudit({ entityId: row!.id, summary: `Uploaded ${f.name} (${sheet.rows.length} rows) for ${spec.label.toLowerCase()} import` });
      return {
        importId: row!.id,
        fileName: f.name,
        headers: sheet.headers,
        sample: sheet.rows.slice(0, 20),
        sampleLines: sheet.lineNumbers.slice(0, 20),
        totalRows: sheet.rows.length,
        suggested: suggestMapping(sheet.headers, spec.fields),
        topic: topics.user(session.userId),
      };
    },
  );
}

function startFor(entity: ImportEntity) {
  const spec = specFor(entity);
  return action(
    {
      module: spec.module,
      perm: 'import',
      input: z.object({
        entity: z.literal(entity),
        importId: z.uuid(),
        mapping: z.record(z.string(), z.string()),
        dryRun: z.boolean(),
      }),
    },
    async ({ tx, session, input }) => {
      const [job] = await tx.select().from(imports).where(eq(imports.id, input.importId));
      if (!job || job.entity !== entity) throw new ActionError('Import not found. Upload the file again.');
      if (job.status === 'running') throw new ActionError('This import is already running.');
      if (job.status === 'succeeded' && job.mapping[DRY_RUN_FLAG] === 'false')
        throw new ActionError('This file was already imported. Upload it again to import once more.');
      const clean: Mapping = {};
      for (const [k, v] of Object.entries(input.mapping)) if (!k.startsWith('__') && v) clean[k] = v;
      const missing = missingRequired(spec, clean);
      if (missing.length) throw new ActionError(`Map these required columns first: ${missing.join(', ')}`);
      await tx
        .update(imports)
        .set({
          mapping: { ...clean, [FILE_FLAG]: job.mapping[FILE_FLAG]!, [NAME_FLAG]: job.mapping[NAME_FLAG]!, [DRY_RUN_FLAG]: String(input.dryRun) },
          status: 'pending',
          processedRows: 0,
          errorRows: [],
          updatedBy: session.userId,
        })
        .where(eq(imports.id, input.importId));
      // Queue after commit: a fast worker must not pick the job up and read the mapping before this update lands.
      after(() => enqueue('import.run', { orgId: session.orgId, userId: session.userId, importId: input.importId }, { retryLimit: 0 }));
      return { queued: true };
    },
  );
}

const previewers = Object.fromEntries(entities.map((e) => [e, previewFor(e)])) as Record<ImportEntity, ReturnType<typeof previewFor>>;
const starters = Object.fromEntries(entities.map((e) => [e, startFor(e)])) as Record<ImportEntity, ReturnType<typeof startFor>>;

export async function previewImport(input: { entity: ImportEntity; file: File }) {
  const fn = previewers[input.entity];
  if (!fn) return { ok: false as const, error: 'Unknown import type' };
  return fn(input as never);
}

export async function startImport(input: { entity: ImportEntity; importId: string; mapping: Mapping; dryRun: boolean }) {
  const fn = starters[input.entity];
  if (!fn) return { ok: false as const, error: 'Unknown import type' };
  return fn(input as never);
}

const statusAction = action(
  { module: 'listings', perm: 'view', input: z.object({ importId: z.uuid() }) },
  async ({ tx, input }): Promise<ImportProgress | null> => {
    const [j] = await tx.select().from(imports).where(eq(imports.id, input.importId));
    if (!j) return null;
    return {
      importId: j.id,
      status: j.status,
      dryRun: j.mapping[DRY_RUN_FLAG] === 'true',
      total: j.totalRows ?? 0,
      processed: j.processedRows,
      created: j.createdRows,
      updated: j.updatedRows,
      errors: j.errorRows.length,
    };
  },
);

export async function getImportStatus(input: { importId: string }) {
  return statusAction(input);
}
