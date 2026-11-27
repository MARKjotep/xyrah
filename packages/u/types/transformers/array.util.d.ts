/**
 * Splits an array into smaller chunks of a specified size.
 * @example chunk([1, 2, 3, 4, 5], 2) // [[1, 2], [3, 4], [5]]
 */
export declare const chunk: <T>(array: T[], size: number) => T[][];
/**
 * Randomly shuffles an array using the Fisher-Yates algorithm immutably.
 * @example shuffle([1, 2, 3, 4]) // [3, 1, 4, 2]
 */
export declare const shuffle: <T>(array: T[]) => T[];
/**
 * Flattens nested arrays up to a specified depth.
 * @example flatten([1, [2, [3]]], 2) // [1, 2, 3]
 */
export declare const flatten: <T>(array: any[], depth?: number) => T[];
