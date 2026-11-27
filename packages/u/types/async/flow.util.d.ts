export type Deferred<T> = {
    promise: Promise<T>;
    resolve: (value: T | PromiseLike<T>) => void;
    reject: (reason?: any) => void;
};
/**
 * Creates a deferred promise handle exposing resolve and reject functions externally.
 * @example
 * const deferred = createDeferred<string>();
 * eventEmitter.on("done", (data) => deferred.resolve(data));
 * const data = await deferred.promise;
 */
export declare const createDeferred: <T>() => Deferred<T>;
/**
 * Executes a promise safely without throwing, returning a tuple of [error, result].
 * Eliminates try-catch blocks in async functions.
 * @example
 * const [err, user] = await toResult(getUser(id));
 * if (err) return handleError(err);
 */
export declare const toResult: <T, E = Error>(promise: Promise<T>) => Promise<[E, null] | [null, T]>;
