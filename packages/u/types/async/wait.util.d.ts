/**
 * Pauses execution for a specified duration in milliseconds.
 *
 * Negative values resolve on the next microtask (`setTimeout(…, 0)`). Values
 * larger than the platform maximum (`2^31 - 1` ms) are clamped so the timer
 * cannot overflow to an immediate callback.
 *
 * @example await sleep(1000);
 */
export declare const sleep: (ms: number) => Promise<void>;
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
export declare const withTimeout: <T>(promise: Promise<T>, ms: number, errorMessage?: string) => Promise<T>;
