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
export declare const retry: <T>(fn: () => Promise<T>, options?: RetryOptions) => Promise<T>;
