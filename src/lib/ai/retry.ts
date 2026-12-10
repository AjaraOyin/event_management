/**
 * Retry with exponential backoff + jitter for transient Gemini errors
 * (429 rate limit, 500/503 overload). Kept free of SDK imports so it's testable.
 */

export const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: {
    attempts?: number;
    baseMs?: number;
    statusOf?: (err: unknown) => number | undefined;
    sleep?: (ms: number) => Promise<void>;
    onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
    /** Don't start another attempt after this many ms since `startedAt`. */
    deadlineMs?: number;
    startedAt?: number;
  } = {},
): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const baseMs = opts.baseMs ?? 1000;
  const statusOf = opts.statusOf ?? ((e) => (e as { status?: number })?.status);
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const startedAt = opts.startedAt ?? Date.now();

  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      const status = statusOf(err);
      if (attempt >= attempts || status === undefined || !RETRYABLE.has(status)) throw err;
      // 1s, 2s, 4s… plus up to 30% jitter so parallel users don't retry in lockstep
      const delay = baseMs * 2 ** (attempt - 1);
      const wait = delay + Math.round(Math.random() * delay * 0.3);
      if (opts.deadlineMs !== undefined && Date.now() - startedAt + wait > opts.deadlineMs) throw err;
      opts.onRetry?.(err, attempt, wait);
      await sleep(wait);
    }
  }
}
