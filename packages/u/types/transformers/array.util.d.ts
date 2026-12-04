/**
 * Splits an array into chunks of `size` (floored, minimum 1).
 * Returns `[]` for non-arrays or non-positive sizes.
 *
 * @example chunk([1, 2, 3, 4, 5], 2) // [[1, 2], [3, 4], [5]]
 */
export declare const chunk: <T>(array: readonly T[], size: number) => T[][];
/**
 * Randomly shuffles an array using the Fisher–Yates algorithm. The input is not
 * mutated. Uses `Math.random`, so it is not suitable for cryptographic use.
 *
 * @example shuffle([1, 2, 3, 4]) // [3, 1, 4, 2]
 */
export declare const shuffle: <T>(array: readonly T[]) => T[];
/**
 * Flattens nested arrays up to `depth`.
 *
 * @example flatten([1, [2, [3]]], 2) // [1, 2, 3]
 */
export declare const flatten: <T>(array: readonly T[], depth?: number) => T[];
