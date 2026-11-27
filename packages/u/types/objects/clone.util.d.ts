/**
 * Creates a deep clone of an object or array using native `structuredClone` when available,
 * with a fallback to JSON serialization.
 *
 * @example const copy = deepClone(original);
 */
export declare const deepClone: <T>(value: T) => T;
