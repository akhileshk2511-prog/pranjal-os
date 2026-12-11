// Import framework types. A target is split in two: a client-safe spec (fields + row schema, used for the
// mapping preview in the browser) and a server-only committer (writes rows inside an org-scoped transaction).
import type { z } from 'zod';
import type { AppModule } from '@/lib/auth/types';

export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  /** Header spellings that auto-map to this field (lower case, any punctuation). */
  aliases: string[];
  hint?: string;
}

export interface ImportSpec<Row = Record<string, unknown>> {
  entity: string;
  label: string;
  /** Permission module checked with the 'import' action. */
  module: AppModule;
  fields: ImportField[];
  /** Turns one mapped record (field key to raw cell text) into a typed row, or fails with a friendly message. */
  rowSchema: z.ZodType<Row, Record<string, string | undefined>>;
  /** Example rows for the downloadable template. */
  sample: Record<string, string>[];
}

/** field key -> source header (exact header text from the file) */
export type Mapping = Record<string, string>;

export interface RowError {
  row: number;
  error: string;
}

export interface ImportProgress {
  importId: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  dryRun: boolean;
  total: number;
  processed: number;
  created: number;
  updated: number;
  errors: number;
}
