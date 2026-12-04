/**
 * Nested & safe property retrieval.
 */
/**
 * Safely extracts a deeply nested **own** property from an object using a dot
 * path or path array. Returns `fallback` when any segment is missing.
 *
 * @example getNested(user, "address.city", "N/A") // "Quezon City"
 * @example getNested(user, ["settings", "theme"], "light") // "dark"
 */
export declare const getNested: <T = any>(obj: any, path: string | (string | number)[], fallback?: T | null) => T | null;
/**
 * Asserts that a value is non-null and defined before returning it, otherwise
 * throws an `Error` with the given message.
 *
 * @example getOrThrow(process.env.API_KEY, "Missing API_KEY environment variable")
 */
export declare const getOrThrow: <T>(val: T | null | undefined, errorMessage?: string) => T;
/**
 * Returns a deduplicated copy of an array, optionally keyed by a property or
 * accessor function.
 *
 * @example getUnique([1, 2, 2, 3]) // [1, 2, 3]
 * @example getUnique(users, "id") // unique users by id
 */
export declare const getUnique: <T>(array: T[], key?: keyof T | ((item: T) => any)) => T[];
/**
 * Returns the first element, or `fallback` for non-arrays and empty arrays.
 *
 * @example getFirst([10, 20, 30]) // 10
 * @example getFirst([], "empty") // "empty"
 */
export declare const getFirst: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Returns the last element, or `fallback` for non-arrays and empty arrays.
 *
 * @example getLast([10, 20, 30]) // 30
 * @example getLast([], null) // null
 */
export declare const getLast: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Returns a random element from an array using `Math.random`.
 *
 * @example getRandom([1, 2, 3, 4]) // 3
 */
export declare const getRandom: <T>(array: T[], fallback?: T | null) => T | null;
/**
 * Picks specific own properties into a new object.
 *
 * @example getPick({ a: 1, b: 2, c: 3 }, ["a", "c"]) // { a: 1, c: 3 }
 */
export declare const getPick: <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]) => Pick<T, K>;
/**
 * Omits specific own properties and returns a new object.
 *
 * @example getOmit({ a: 1, b: 2, c: 3 }, ["b"]) // { a: 1, c: 3 }
 */
export declare const getOmit: <T extends Record<string, any>, K extends keyof T>(obj: T, keys: K[]) => Omit<T, K>;
/**
 * Parses a single HTTP `Range` header (e.g. `"bytes=0-1023"`) into an inclusive
 * `[start, end, total]` tuple.
 *
 * Handles:
 * - explicit ranges: `bytes=200-1000`
 * - open-ended ranges: `bytes=1000-` → to EOF
 * - suffix ranges: `bytes=-500` → last 500 bytes
 *
 * The returned range is always satisfiable for `fileSize > 0`: invalid,
 * multi-range or unsatisfiable headers fall back to the whole file. Consumers
 * that must answer `416` should validate the header before calling this helper.
 *
 * @example getByteRange(5000, "bytes=0-1023") // [0, 1023, 5000]
 * @example getByteRange(5000, "bytes=1000-") // [1000, 4999, 5000]
 * @example getByteRange(5000, "bytes=-500") // [4500, 4999, 5000]
 */
export declare const getByteRange: (fileSize: number, rangeHeader: string) => [startByte: number, endByte: number, totalSize: number];
