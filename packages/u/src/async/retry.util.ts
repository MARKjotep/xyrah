import { sleep } from "./wait.util";

export type RetryOptions = {
  retries?: number;
  delayMs?: number;
  backoffFactor?: number;
};

/**
 * Retries an asynchronous operation with support for fixed delays or exponential backoff.
 * @example await retry(() => api.connect(), { retries: 3, delayMs: 500, backoffFactor: 2 });
 */
export const retry = async <T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> => {
  const retries = options.retries ?? 3;
  const backoffFactor = options.backoffFactor ?? 1;
  let currentDelay = options.delayMs ?? 0;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        if (currentDelay > 0) {
          await sleep(currentDelay);
          currentDelay *= backoffFactor;
        }
      }
    }
  }

  throw lastError;
};
