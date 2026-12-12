// LLM adapter: Claude when live, a deterministic offline mock otherwise.
//   import { complete, json, llmMode } from '@/integrations/llm';
//   const r = await json({ task: 'lead_summary', promptVersion: 'v1', prompt }, { schema, mock: () => ({ ... }) });
// Live only when LIVE_MODE=true AND ANTHROPIC_API_KEY is set AND we are not under a test runner. Dev and tests
// never reach the network. Store r.provider, r.model, r.tokensIn/out and r.promptVersion with every output.
import 'server-only';
import { z } from 'zod';
import { anthropicComplete } from './anthropic';
import { estimateTokens, mockText } from './mock';
import { LlmError, type CompleteOptions, type JsonOptions, type LlmJsonResult, type LlmRequest, type LlmTextResult } from './types';

export type * from './types';
export { LlmError } from './types';
export { estimateTokens, stableHash } from './mock';
export { recordAiOutput, assertAiQuota, AI_HOURLY_LIMIT } from './ledger';

/** Default Claude model. Override with LLM_MODEL. */
export const DEFAULT_MODEL = 'claude-opus-5-5';
export const MOCK_MODEL = 'mock-llm-1';

export function llmMode(): 'live' | 'mock' {
  const underTest = !!process.env.VITEST || process.env.NODE_ENV === 'test' || !!process.env.PLAYWRIGHT_TEST;
  return process.env.LIVE_MODE === 'true' && !!process.env.ANTHROPIC_API_KEY && !underTest ? 'live' : 'mock';
}

export function llmModel(): string {
  return llmMode() === 'live' ? process.env.LLM_MODEL || DEFAULT_MODEL : MOCK_MODEL;
}

function mockUsage(req: LlmRequest, out: string, started: number) {
  return {
    provider: 'mock' as const,
    model: MOCK_MODEL,
    tokensIn: estimateTokens((req.system ?? '') + req.prompt),
    tokensOut: estimateTokens(out),
    latencyMs: Date.now() - started,
    promptVersion: req.promptVersion,
  };
}

/** Plain text answer. */
export async function complete(req: LlmRequest, opts: CompleteOptions = {}): Promise<LlmTextResult> {
  const started = Date.now();
  if (llmMode() === 'mock') {
    const text = (opts.mock ?? mockText)(req);
    return { text, ...mockUsage(req, text, started) };
  }
  const r = await anthropicComplete(req, llmModel(), null);
  return { text: r.text, provider: 'anthropic', model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, latencyMs: Date.now() - started, promptVersion: req.promptVersion };
}

/** Structured answer validated against the zod schema (structured outputs when live). */
export async function json<S extends z.ZodType>(req: LlmRequest, opts: JsonOptions<S>): Promise<LlmJsonResult<z.infer<S>>> {
  const started = Date.now();
  if (llmMode() === 'mock') {
    const data = opts.schema.parse(opts.mock(req)) as z.infer<S>;
    return { data, ...mockUsage(req, JSON.stringify(data), started) };
  }
  const schema = z.toJSONSchema(opts.schema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  const r = await anthropicComplete(req, llmModel(), schema);
  let raw: unknown;
  try {
    raw = JSON.parse(r.text);
  } catch {
    throw new LlmError('The AI answer was not valid JSON', 'invalid_output');
  }
  const parsed = opts.schema.safeParse(raw);
  if (!parsed.success) throw new LlmError('The AI answer did not match the expected shape', 'invalid_output');
  return {
    data: parsed.data as z.infer<S>,
    provider: 'anthropic',
    model: r.model,
    tokensIn: r.tokensIn,
    tokensOut: r.tokensOut,
    latencyMs: Date.now() - started,
    promptVersion: req.promptVersion,
  };
}
