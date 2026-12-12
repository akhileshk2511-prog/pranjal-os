// LLM adapter contract. Every AI feature goes through complete() or json() in ./index.ts, never the SDK directly,
// so the offline mock, the live gate (LIVE_MODE=true plus ANTHROPIC_API_KEY) and token accounting live in one place.
import type { z } from 'zod';

export type LlmProvider = 'mock' | 'anthropic';
export type LlmEffort = 'low' | 'medium' | 'high';

export interface LlmRequest {
  /** Stable task name, e.g. "lead_summary". Used for logs and to pick the mock. */
  task: string;
  /** Bump when the prompt text changes, so stored outputs say which prompt made them. */
  promptVersion: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
  effort?: LlmEffort;
}

export interface LlmUsage {
  provider: LlmProvider;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  promptVersion: string;
}

export interface LlmTextResult extends LlmUsage {
  text: string;
}

export interface LlmJsonResult<T> extends LlmUsage {
  data: T;
}

export interface CompleteOptions {
  /** Deterministic offline answer. Without it the mock returns a short neutral line. */
  mock?: (req: LlmRequest) => string;
}

export interface JsonOptions<S extends z.ZodType> {
  schema: S;
  /** Deterministic offline answer. Required: the mock never invents structure on its own. */
  mock: (req: LlmRequest) => z.infer<S>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly code: 'refused' | 'invalid_output' | 'truncated' | 'upstream' | 'rate_limited',
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
