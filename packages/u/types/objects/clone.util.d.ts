/**
 * Creates a deep clone using native `structuredClone` when available.
 *
 * When `structuredClone` is unavailable or rejects (for example on functions),
 * falls back to JSON serialization, which is lossy: class instances become plain
 * objects and functions, symbols, `undefined`, `Map` and `Set` contents are lost.
 * Circular structures throw instead of hanging.
 *
 * @example const copy = deepClone(original);
 */
export declare const deepClone: <T>(value: T) => T;
