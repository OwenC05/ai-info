import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod/v4';

export type ModelId = 'claude-haiku-5-5' | 'claude-sonnet-5-5' | 'claude-opus-5-5';

interface Rates {
  /** US dollars per million tokens. */
  inputPerMTok: number;
  outputPerMTok: number;
}

interface ModelInfo extends Rates {
  name: string;
  /** Some models charge more once the prompt passes a certain size. */
  longPrompt?: Rates & { overTokens: number };
  /**
   * How hard the model thinks before answering. Each model is run at its own documented
   * default, stated here so that a change in the API's default cannot change the output.
   */
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Whether the API can re-run, on another model, a request this model's safety filters declined. */
  serverFallback: boolean;
}

export const MODELS: Record<ModelId, ModelInfo> = {
  'claude-haiku-5-5': {
    name: 'Claude Haiku 5.5',
    inputPerMTok: 0.1,
    outputPerMTok: 0.5,
    longPrompt: { overTokens: 100_000, inputPerMTok: 0.5, outputPerMTok: 2.5 },
    effort: 'medium',
    serverFallback: false,
  },
  'claude-sonnet-5-5': {
    name: 'Claude Sonnet 5.5',
    inputPerMTok: 2,
    outputPerMTok: 10,
    effort: 'high',
    serverFallback: true,
  },
  'claude-opus-5-5': {
    name: 'Claude Opus 5.5',
    inputPerMTok: 4,
    outputPerMTok: 20,
    effort: 'medium',
    serverFallback: true,
  },
};

export function estimateCost(model: ModelId, inputTokens: number, outputTokens: number): number {
  const info = MODELS[model];
  const rates = info.longPrompt && inputTokens > info.longPrompt.overTokens ? info.longPrompt : info;
  return (inputTokens * rates.inputPerMTok + outputTokens * rates.outputPerMTok) / 1_000_000;
}

export interface CallUsage {
  label: string;
  model: ModelId;
  /** Differs from `model` when the API answered with its fallback model; the cost is then approximate. */
  servedBy: string;
  inputTokens: number;
  /** Includes the model's thinking, which is billed as output but not returned. */
  outputTokens: number;
  costUsd: number;
  seconds: number;
}

/** The model's safety filters declined the request, and no fallback model answered it either. */
export class RefusalError extends Error {
  constructor(
    label: string,
    model: ModelId,
    readonly category: string | null,
  ) {
    super(`${MODELS[model].name} declined the ${label} request${category ? ` (category: ${category})` : ''}`);
    this.name = 'RefusalError';
  }
}

export interface StructuredRequest<Schema extends z.ZodType> {
  /** Names the call in logs and errors, e.g. "triage". */
  label: string;
  model: ModelId;
  system: string;
  user: string;
  schema: Schema;
  /** Ceiling on output, which includes the model's thinking as well as the reply. */
  maxTokens: number;
}

let client: Anthropic | undefined;

/** One request to Claude whose reply must be JSON matching `schema`. */
export async function callStructured<Schema extends z.ZodType>(
  request: StructuredRequest<Schema>,
): Promise<{ data: z.infer<Schema>; usage: CallUsage }> {
  const info = MODELS[request.model];
  const started = Date.now();
  client ??= new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

  // Streamed because a long reply can outlast the time a single HTTP response is allowed.
  const stream = client.beta.messages.stream({
    model: request.model,
    max_tokens: request.maxTokens,
    system: request.system,
    messages: [{ role: 'user', content: request.user }],
    output_config: { effort: info.effort, format: zodOutputFormat(request.schema) },
    // News about security incidents can trip a safety filter by mistake. Where the API
    // supports it, let it re-run a declined request on its recommended fallback model.
    ...(info.serverFallback && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === 'refusal') {
    throw new RefusalError(request.label, request.model, message.stop_details?.category ?? null);
  }
  if (message.stop_reason === 'max_tokens') {
    throw new Error(`The ${request.label} reply was cut off at ${request.maxTokens} output tokens`);
  }

  // Text written before a switch to the fallback model is an abandoned partial reply.
  let json = '';
  for (const block of message.content) {
    if (block.type === 'fallback') json = '';
    else if (block.type === 'text') json += block.text;
  }

  let data: z.infer<Schema>;
  try {
    data = request.schema.parse(JSON.parse(json));
  } catch (err) {
    throw new Error(`The ${request.label} reply did not match the expected format: ${err instanceof Error ? err.message : err}`);
  }

  const { usage } = message;
  const inputTokens = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
  return {
    data,
    usage: {
      label: request.label,
      model: request.model,
      servedBy: message.model,
      inputTokens,
      outputTokens: usage.output_tokens,
      costUsd: estimateCost(request.model, inputTokens, usage.output_tokens),
      seconds: Math.round((Date.now() - started) / 1000),
    },
  };
}

/** A plain account of an API failure that the person running this can act on, or null for anything else. */
export function explainApiError(err: unknown): string | null {
  if (err instanceof Anthropic.AuthenticationError) {
    return (
      'The Anthropic API rejected the key (401). Check ANTHROPIC_API_KEY in .env: it should be a key created at ' +
      'https://platform.claude.com/settings/keys, copied whole, with nothing else on the line.'
    );
  }
  if (err instanceof Anthropic.RateLimitError) {
    return `The Anthropic API is rate-limiting this account; wait a minute and run it again. (${err.message})`;
  }
  return null;
}

export function describeUsage(usage: CallUsage): string {
  const fallback = usage.servedBy === usage.model ? '' : ` (answered by ${usage.servedBy}; cost approximate)`;
  return (
    `${usage.label}: ${MODELS[usage.model].name}, ${usage.inputTokens.toLocaleString('en-US')} tokens in, ` +
    `${usage.outputTokens.toLocaleString('en-US')} out, $${usage.costUsd.toFixed(3)}, ${usage.seconds}s${fallback}`
  );
}
