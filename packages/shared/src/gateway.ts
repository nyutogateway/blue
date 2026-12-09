// AI gateway contract. Every external AI call goes through one implementation of
// these interfaces so cost is recorded, budgets are enforced and providers can be swapped.

export type Capability = "text" | "image_generate" | "image_edit" | "background_remove" | "transcribe";

export interface Price {
  provider: string;
  model: string;
  /** USD per 1M tokens */
  inputPerMTok?: number;
  outputPerMTok?: number;
  cacheReadPerMTok?: number;
  /** USD per generated image or per call, for image services */
  perImage?: number;
}

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  images?: number;
}

export interface CallContext {
  tenantId: string;
  stepRunId: string;
  promptVersionId?: string;
}

export interface TextRequest {
  system: string;
  /** Untrusted outside text (transcripts, research, competitor pages). Passed as data, never as instructions. */
  documents?: { title: string; content: string }[];
  images?: { mediaType: "image/png" | "image/jpeg"; base64: string }[];
  prompt: string;
  /** JSON schema the answer must follow */
  outputSchema?: Record<string, unknown>;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  maxTokens?: number;
}

export interface TextResult<T = unknown> {
  output: T;
  usage: Usage;
  stopReason: string;
  model: string;
}

export interface TextProvider {
  readonly provider: string;
  generate<T>(model: string, req: TextRequest): Promise<TextResult<T>>;
}

export interface ImageProvider {
  readonly provider: string;
  generate(model: string, req: { prompt: string; width: number; height: number }): Promise<{
    png: Uint8Array;
    usage: Usage;
  }>;
}

export class BudgetExceeded extends Error {
  readonly scope: string;
  readonly limitUsd: number;
  readonly spentUsd: number;
  constructor(scope: string, limitUsd: number, spentUsd: number) {
    super(`budget ${scope} exceeded: ${spentUsd.toFixed(4)} of ${limitUsd.toFixed(2)} USD`);
    this.scope = scope;
    this.limitUsd = limitUsd;
    this.spentUsd = spentUsd;
  }
}

/** Cost of one call from a price row and the usage the provider reported. */
export function costUsd(price: Price, usage: Usage): number {
  const m = 1_000_000;
  const uncachedInput = (usage.inputTokens ?? 0) - (usage.cacheReadTokens ?? 0);
  return (
    (Math.max(uncachedInput, 0) * (price.inputPerMTok ?? 0)) / m +
    ((usage.cacheReadTokens ?? 0) * (price.cacheReadPerMTok ?? price.inputPerMTok ?? 0)) / m +
    ((usage.outputTokens ?? 0) * (price.outputPerMTok ?? 0)) / m +
    (usage.images ?? 0) * (price.perImage ?? 0)
  );
}

/**
 * Decide whether a call may start. estimateUsd is a conservative upper bound for the call;
 * spentUsd is what the scope has used so far (from ai_runs).
 */
export function checkBudget(scope: string, limitUsd: number, spentUsd: number, estimateUsd: number): void {
  if (spentUsd + estimateUsd > limitUsd) throw new BudgetExceeded(scope, limitUsd, spentUsd);
}
