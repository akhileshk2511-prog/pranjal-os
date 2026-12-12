// Offline mock helpers. Deterministic: the same input always gives the same output, so tests and demos are stable.
import type { LlmRequest } from './types';

/** Rough token count (about 4 characters per token) for mock usage figures and rate limits. */
export function estimateTokens(s: string): number {
  return Math.max(1, Math.ceil(s.length / 4));
}

/** Small stable hash, handy for picking between canned variants in feature mocks. */
export function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Fallback text when a feature gives no mock of its own. */
export function mockText(req: LlmRequest): string {
  return `Offline AI (test mode) for ${req.task}. Connect a live model to get a real answer.`;
}
