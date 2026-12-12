// Live Claude call. Only reached from ./index.ts when llmMode() is 'live'; never imported by tests directly.
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { LlmError, type LlmRequest } from './types';

let client: Anthropic | null = null;

export async function anthropicComplete(
  req: LlmRequest,
  model: string,
  schema: Record<string, unknown> | null,
): Promise<{ text: string; model: string; tokensIn: number; tokensOut: number }> {
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 2 });
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: req.maxTokens ?? 4000,
      // Server-side fallback: if the model declines, the API reroutes by refusal category inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      ...(req.system ? { system: req.system } : {}),
      output_config: {
        effort: req.effort ?? 'low',
        ...(schema ? { format: { type: 'json_schema' as const, schema } } : {}),
      },
      messages: [{ role: 'user', content: req.prompt }],
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new LlmError('The AI service is busy, try again shortly', 'rate_limited');
    if (e instanceof Anthropic.APIError) throw new LlmError(`AI service error ${e.status ?? ''}`.trim(), 'upstream');
    throw new LlmError('Could not reach the AI service', 'upstream');
  }
  if (res.stop_reason === 'refusal') throw new LlmError('The AI declined this request', 'refused');
  if (res.stop_reason === 'max_tokens') throw new LlmError('The AI answer was cut off', 'truncated');
  const text = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return { text, model: res.model, tokensIn: res.usage.input_tokens, tokensOut: res.usage.output_tokens };
}
