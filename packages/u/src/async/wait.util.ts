/**
 * Pauses execution for a specified duration in milliseconds.
 *
 * Negative values resolve on the next microtask (`setTimeout(…, 0)`). Values
 * larger than the platform maximum (`2^31 - 1` ms) are clamped so the timer
 * cannot overflow to an immediate callback.
 *
 * @example await sleep(1000);
 */
export const sleep = (ms: number): Promise<void> => {
  const delay = Number.isFinite(ms) ? Math.min(2_147_483_647, Math.max(0, ms)) : 0;
  return new Promise((resolve) => setTimeout(resolve, delay));
};

/**
 * Wraps a promise to reject with an error if it does not settle within the
 * given timeframe.
 *
 * The underlying promise is **not** cancelled; attach an `AbortSignal` to the
 * operation itself if cancellation matters. The timer is always cleared.
 *
 * @example
 * const result = await withTimeout(fetchData(), 5000, "Request timed out");
 */
export const withTimeout = async <T>(
  promise: Promise<T>,
  ms: number,
  errorMessage = "Operation timed out",
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorMessage)), Math.max(0, ms));
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};
