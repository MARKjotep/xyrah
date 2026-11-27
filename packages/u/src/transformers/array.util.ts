/**
 * Splits an array into smaller chunks of a specified size.
 * @example chunk([1, 2, 3, 4, 5], 2) // [[1, 2], [3, 4], [5]]
 */
export const chunk = <T>(array: T[], size: number): T[][] => {
  if (!Array.isArray(array) || size <= 0) return [];
  const result: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
};

/**
 * Randomly shuffles an array using the Fisher-Yates algorithm immutably.
 * @example shuffle([1, 2, 3, 4]) // [3, 1, 4, 2]
 */
export const shuffle = <T>(array: T[]): T[] => {
  if (!Array.isArray(array)) return [];
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy[i];
    copy[i] = copy[j]!;
    copy[j] = temp!;
  }
  return copy;
};

/**
 * Flattens nested arrays up to a specified depth.
 * @example flatten([1, [2, [3]]], 2) // [1, 2, 3]
 */
export const flatten = <T>(array: any[], depth = 1): T[] => {
  if (!Array.isArray(array)) return [];
  return array.flat(depth) as T[];
};
