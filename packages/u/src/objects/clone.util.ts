/**
 * Creates a deep clone of an object or array using native `structuredClone` when available,
 * with a fallback to JSON serialization.
 *
 * @example const copy = deepClone(original);
 */
export const deepClone = <T>(value: T): T => {
  if (value === null || typeof value !== "object") return value;

  // Use native cross-runtime structuredClone if available
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(value);
    } catch {
      // Fallback if target contains non-cloneable elements
    }
  }

  return JSON.parse(JSON.stringify(value));
};
