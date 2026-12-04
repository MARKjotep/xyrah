/**
 * Splits an array into chunks of `size` (floored, minimum 1).
 * Returns `[]` for non-arrays or non-positive sizes.
 *
 * @example chunk([1, 2, 3, 4, 5], 2) // [[1, 2], [3, 4], [5]]
 */
export const chunk = <T>(array: readonly T[], size: number): T[][] => {
  if (!Array.isArray(array)) return [];
  const width = Math.floor(size);
  if (!Number.isFinite(width) || width <= 0) return [];

  const result: T[][] = [];
  for (let i = 0; i < array.length; i += width) {
    result.push(array.slice(i, i + width));
  }
  return result;
};

/**
 * Randomly shuffles an array using the Fisher–Yates algorithm. The input is not
 * mutated. Uses `Math.random`, so it is not suitable for cryptographic use.
 *
 * @example shuffle([1, 2, 3, 4]) // [3, 1, 4, 2]
 */
export const shuffle = <T>(array: readonly T[]): T[] => {
  if (!Array.isArray(array)) return [];
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const current = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = current;
  }
  return copy;
};

/**
 * Flattens nested arrays up to `depth`.
 *
 * @example flatten([1, [2, [3]]], 2) // [1, 2, 3]
 */
export const flatten = <T>(array: readonly T[], depth = 1): T[] => {
  if (!Array.isArray(array)) return [];
  return array.flat(Math.max(0, Math.floor(depth))) as T[];
};
