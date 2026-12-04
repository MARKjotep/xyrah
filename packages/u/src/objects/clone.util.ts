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
export const deepClone = <T>(value: T): T => {
  if (value === null || typeof value !== "object") return value;

  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      // Fall through to the JSON fallback for non-cloneable values.
    }
  }

  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch (error) {
    throw new TypeError(
      `deepClone could not clone the value: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
};
