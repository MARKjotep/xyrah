/**
 * Pauses execution for a specified duration in milliseconds.
 * @example await sleep(1000);
 */
export const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
};

/**
 * Wraps a promise to reject with an error if it does not settle within the given timeframe.
 * @example const result = await withTimeout(fetchData(), 5000, "Request timed out");
 */
export const withTimeout = async <T>(
  promise: Promise<T>,
  ms: number,
  errorMessage = "Operation timed out",
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorMessage)), ms);
  });

  return await Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
};
