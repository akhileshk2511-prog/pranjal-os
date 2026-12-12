// Plain-language reports: text -> a custom report definition (LLM, with the offline parser as mock and fallback) ->
// validated by the builder's own whitelist schema -> run with the person's report scope. Never SQL from the model.
import 'server-only';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { assertAiQuota, json, llmMode, LlmError, recordAiOutput, type LlmUsage } from '@/integrations/llm';
import type { Session } from '@/lib/auth/types';
import { customDefinitionSchema, ENTITIES, type CustomDefinition } from '@/modules/reports/custom';
import { runCustomTx } from '@/modules/reports/run';
import type { ReportResult } from '@/modules/reports/types';
import { parseNlReport, type NlReportDraft } from './parse';

export const NL_REPORT_PROMPT_VERSION = 'nl-report-v1';

const PRESETS = ['today', '7d', '30d', '90d', 'mtd', 'last_month', 'qtd', 'fy'] as const;
const key = z.string().regex(/^[a-z_0-9]{1,40}$/);
export const nlReportSchema = z.object({
  object: key,
  mode: z.literal('summary').default('summary'),
  groupBy: z.array(key).min(1).max(2),
  measures: z.array(key).min(1).max(6),
  fields: z.array(key).max(0).default([]),
  filters: z.array(z.object({ field: key, value: z.string().min(1).max(120) })).max(6).default([]),
  chart: z.enum(['bar', 'line', 'none']).default('bar'),
  preset: z.enum(PRESETS).default('30d'),
  title: z.string().min(1).max(80),
});

function catalogue(): string {
  return ENTITIES.map((e) => `${e.key}: group by [${e.dims.map((d) => d.key).join(', ')}]; numbers [${e.measures.map((m) => m.key).join(', ')}]`).join('\n');
}

export function toDefinition(d: NlReportDraft): CustomDefinition | null {
  const r = customDefinitionSchema.safeParse({ object: d.object, mode: 'summary', groupBy: d.groupBy, measures: d.measures, fields: [], filters: d.filters, chart: d.chart });
  return r.success ? r.data : null;
}

export interface NlReportResult {
  text: string;
  draft: NlReportDraft;
  definition: CustomDefinition;
  result: ReportResult | null;
  provider: string;
  fallback: boolean;
  aiOutputId: string;
}

/** Interprets and runs a report as the session. Returns null result when the person may not see that data. */
export async function runNlReport(session: Session, text: string, now = new Date()): Promise<NlReportResult> {
  const clean = text.trim().slice(0, 300);
  const parsed = parseNlReport(clean);
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    if (llmMode() === 'live') await assertAiQuota(tx, session.orgId);
    let draft = parsed;
    let usage: LlmUsage = { provider: 'mock', model: 'parser', tokensIn: 0, tokensOut: 0, latencyMs: 0, promptVersion: NL_REPORT_PROMPT_VERSION };
    let fallback = false;
    try {
      const r = await json(
        {
          task: 'nl_report', promptVersion: NL_REPORT_PROMPT_VERSION, effort: 'low', maxTokens: 500,
          system: `You turn a question about a Mumbai brokerage's numbers into a report definition. Only use these keys:\n${catalogue()}\nFilters use a group-by key and its label value (for example temperature = Hot). Preset is the date range. Title is short, plain English.`,
          prompt: `Question: ${clean}`,
        },
        { schema: nlReportSchema, mock: () => parsed },
      );
      usage = r;
      draft = r.data;
    } catch (err) {
      if (err instanceof LlmError && err.code === 'rate_limited') throw err;
      fallback = true;
    }
    let definition = toDefinition(draft);
    if (!definition) {
      // A live answer that names keys outside the whitelist falls back to the parser.
      draft = parsed;
      fallback = true;
      definition = toDefinition(parsed)!;
    }
    const result = await runCustomTx(tx, session, definition, draft.title, { preset: draft.preset }, now, 'nl');
    const aiOutputId = await recordAiOutput(tx, {
      orgId: session.orgId, userId: session.userId, kind: 'nl_report', subjectType: null, subjectId: null, usage,
      output: { text: clean, definition, preset: draft.preset, fallback }, status: 'auto_applied',
    });
    return { text: clean, draft, definition, result, provider: usage.provider, fallback, aiOutputId };
  });
}

/** Simple router: questions about numbers go to reports, everything else to search. */
export function looksLikeReport(text: string): boolean {
  return /\b(how many|count|number of|report|breakdown|broken down|by source|by agent|by month|per agent|per source|conversion|trend|total|sum of|average|avg)\b/i.test(text);
}
