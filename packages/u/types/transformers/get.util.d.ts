/**
 * Nested & Safe Property Retrieval
 */
/**
 * Safely extracts a deeply nested property from an object using a dot-notation string or path array.
 * Returns the fallback value if the property path resolves to undefined or null.
 * @example getNested(user, "address.city", "N/A") // "Quezon City"
 * @example getNested(user, ["settings", "theme"], "light") // "dark"
 */
export declare const getNested: <T = any>(obj: any, path: string | (string | number)[], fallback?: T | null) => T | null;
/**
 * Asserts that a value is non-null and defined before returning it, otherwise throws a specified Error.
 * Useful for runtime boundary assertions (e.g., environment variables, API responses).
 * @example getOrThrow(process.env.API_KEY, "Missing API_KEY environment variable")
 */
export declare const getOrThrow: <T>(val: T | null | undefined, errorMessage?: string) => T;
/**
 * Returns a deduplicated copy of an array.
 * Accepts an optional key accessor or string property key for array of objects.
 * @example getUnique([1, 2, 2, 3]) // [1, 2, 3]
 * @example getUnique(users, "id") // Unique users by id
 */
export declare const getUnique: <T>(array: T[], key?: keyof T | ((item: T) => any)) => T[];
/**
 * Safely retrieves the first element of an array or returns a fallback if empty or undefined.
 * @example getFirst([10, 20, 30]) // 10
 * @example getFirst([], "empty") // "empty"
 */
export declare const getFirst: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Safely retrieves the last element of an array or returns a fallback if empty or undefined.
 * @example getLast([10, 20, 30]) // 30
 * @example getLast([], null) // null
 */
export declare const getLast: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Returns a random element from an array.
 * @example getRandom([1, 2, 3, 4]) // 3
 */
export declare const getRandom: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Extracts specific object properties into a new object (pick utility).
 * @example getPick({ a: 1, b: 2, c: 3 }, ["a", "c"]) // { a: 1, c: 3 }
 */
export declare const getPick: <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]) => Pick<T, K>;
/**
 * Omits specific object properties and returns a new object (omit utility).
 * @example getOmit({ a: 1, b: 2, c: 3 }, ["b"]) // { a: 1, c: 3 }
 */
export declare const getOmit: <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]) => Omit<T, K>;
/**
 * Parses an HTTP `Range` header string (e.g., "bytes=0-1023") into start, end,
 * and total file size byte offsets for partial content/streaming responses.
 *
 * @param fileSize - Total size of the target file in bytes
 * @param rangeHeader - Raw HTTP Range header string (e.g. "bytes=200-1000" or "bytes=500-")
 * @returns A tuple containing `[startByte, endByte, totalFileSize]`
 *
 * @example
 * getByteRange(5000, "bytes=0-1023")
 * // Returns [0, 1023, 5000]
 *
 * @example
 * getByteRange(5000, "bytes=1000-")
 * // Returns [1000, 4999, 5000]
 */
export declare const getByteRange: (fileSize: number, rangeHeader: string) => [startByte: number, endByte: number, totalSize: number];
