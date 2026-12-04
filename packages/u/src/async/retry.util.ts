import { sleep } from "./wait.util";

/** Options controlling {@link retry}. */
export type RetryOptions = {
  /** Number of retries *after* the first attempt. Defaults to `3` (4 attempts total). */
  retries?: number;
  /** Initial delay in milliseconds before the first retry. Defaults to `0` (no delay). */
  delayMs?: number;
  /** Multiplier applied to the delay after every retry. Defaults to `1` (fixed delay). */
  backoffFactor?: number;
  /** Called after every failed attempt, before the next sleep. */
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
  /** Return `false` to stop retrying and rethrow the current error. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
};

/**
 * Retries an asynchronous operation with support for fixed delays or
 * exponential backoff.
 *
 * `retries` counts retries, not attempts: `retries: 3` means at most **four**
 * calls to `fn`. When every attempt fails the last error is rethrown.
 *
 * @example
 * await retry(() => api.connect(), {
 *   retries: 3,
 *   delayMs: 500,
 *   backoffFactor: 2,
 * });
 */
export const retry = async <T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> => {
  const retries = Math.max(0, Math.floor(options.retries ?? 3));
  const backoffFactor = Math.max(1, options.backoffFactor ?? 1);
  let currentDelay = Math.max(0, options.delayMs ?? 0);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (attempt === retries) break;
      if (options.shouldRetry && !options.shouldRetry(error, attempt)) break;

      if (currentDelay > 0) {
        options.onRetry?.(error, attempt, currentDelay);
        await sleep(currentDelay);
        currentDelay *= backoffFactor;
      } else {
        options.onRetry?.(error, attempt, 0);
      }
    }
  }

  throw lastError;
};
