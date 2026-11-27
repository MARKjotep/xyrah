export type RetryOptions = {
    retries?: number;
    delayMs?: number;
    backoffFactor?: number;
};
/**
 * Retries an asynchronous operation with support for fixed delays or exponential backoff.
 * @example await retry(() => api.connect(), { retries: 3, delayMs: 500, backoffFactor: 2 });
 */
export declare const retry: <T>(fn: () => Promise<T>, options?: RetryOptions) => Promise<T>;
