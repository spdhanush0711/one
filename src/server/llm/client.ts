import { GoogleGenAI, type Schema } from "@google/genai";

export const FALLBACK_DISCLOSURE = "Columns were matched without AI";
const MAX_429_RETRIES = 2;
const MAX_TOTAL_RETRY_WAIT_MS = 30_000;

export interface LlmJsonCallOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly systemInstruction: string;
  readonly prompt: string;
  readonly responseSchema: Schema;
}

export interface LlmClient {
  generateJson(options: LlmJsonCallOptions): Promise<string>;
}

/** Detect HTTP 429 rate-limit errors from @google/genai or fetch responses. */
export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /\b429\b|resource_exhausted|rate limit/i.test(msg);
}

/** Detect daily-quota errors which must not be retried (spec §10.3). */
export function isDailyQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : JSON.stringify(err ?? "");
  return /per\s*day|daily|PerDay|requests_per_day/i.test(msg);
}

/** Parse retry delay (e.g. "5s", "2500ms", or RetryInfo) from error text. */
export function extractRetryDelayMs(err: unknown): number {
  const text = err instanceof Error ? err.message : JSON.stringify(err ?? "");
  const secMatch = text.match(/retry(?:\s+in|\s*delay["':\s]+)(\d+(?:\.\d+)?)\s*s\b/i);
  if (secMatch) {
    return Math.max(250, Math.ceil(Number(secMatch[1]) * 1000));
  }
  const msMatch = text.match(/(\d+)\s*ms\b/i);
  if (msMatch) {
    return Math.max(250, Number(msMatch[1]));
  }
  return 2000;
}

/**
 * Execute an async Gemini operation with spec §10.3 rate-limit policy:
 * - Daily quota errors are never retried.
 * - HTTP 429 retries at most 2 times, honouring delay, capped at 30s total wait.
 */
export async function withRateLimitRetry<T>(
  fn: () => Promise<T>,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  let attempts = 0;
  let totalWaitedMs = 0;

  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (!isRateLimitError(err) || isDailyQuotaError(err)) {
        throw err;
      }
      if (attempts >= MAX_429_RETRIES) {
        throw err;
      }
      const delayMs = extractRetryDelayMs(err);
      if (totalWaitedMs + delayMs > MAX_TOTAL_RETRY_WAIT_MS) {
        throw err;
      }
      attempts += 1;
      totalWaitedMs += delayMs;
      await sleep(delayMs);
    }
  }
}

/** Production Gemini client using @google/genai without deprecated sampling args. */
export const geminiClient: LlmClient = {
  async generateJson(options: LlmJsonCallOptions): Promise<string> {
    const ai = new GoogleGenAI({ apiKey: options.apiKey });
    return withRateLimitRetry(async () => {
      const response = await ai.models.generateContent({
        model: options.model,
        contents: options.prompt,
        config: {
          systemInstruction: options.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: options.responseSchema,
        },
      });
      return response.text ?? "";
    });
  },
};
