/**
 * Pauses execution for a specified duration in milliseconds.
 * @example await sleep(1000);
 */
export declare const sleep: (ms: number) => Promise<void>;
/**
 * Wraps a promise to reject with an error if it does not settle within the given timeframe.
 * @example const result = await withTimeout(fetchData(), 5000, "Request timed out");
 */
export declare const withTimeout: <T>(promise: Promise<T>, ms: number, errorMessage?: string) => Promise<T>;
