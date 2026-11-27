/**
 * Restricts a number to fall within an inclusive minimum and maximum range.
 *
 * @param val - Target value to clamp
 * @param min - Lower boundary limit
 * @param max - Upper boundary limit
 * @returns Clamped numeric value
 *
 * @example clamp(150, 0, 100) // 100
 * @example clamp(-10, 0, 100) // 0
 */
export const clamp = (val: number, min: number, max: number): number => {
  return Math.min(Math.max(val, min), max);
};

/**
 * Safely rounds a floating-point number to a specified number of decimal places without floating-point inaccuracies.
 *
 * @param val - Number to round
 * @param decimals - Decimal places to retain (default: 2)
 *
 * @example roundTo(3.14159, 2) // 3.14
 * @example roundTo(1.005, 2) // 1.01
 */
export const roundTo = (val: number, decimals = 2): number => {
  if (Number.isNaN(val)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

/**
 * Checks whether a numeric value falls inclusively within a specified range.
 *
 * @example inRange(5, 1, 10) // true
 * @example inRange(15, 1, 10) // false
 */
export const inRange = (val: number, min: number, max: number): boolean => {
  return val >= min && val <= max;
};

/**
 * Performs linear interpolation between two values for a given ratio `t` (0 to 1).
 *
 * @example lerp(0, 100, 0.5) // 50
 */
export const lerp = (start: number, end: number, t: number): number => {
  return start + (end - start) * clamp(t, 0, 1);
};

/**
 * Calculates the percentage of a value relative to a total amount.
 *
 * @example toPercentage(25, 200) // 12.5
 */
export const toPercentage = (
  value: number,
  total: number,
  decimals = 2,
): number => {
  if (total === 0 || Number.isNaN(value) || Number.isNaN(total)) return 0;
  return roundTo((value / total) * 100, decimals);
};

/**
 * Calculates a specific percentage value from a total amount.
 *
 * @example fromPercentage(15, 200) // 30 (15% of 200)
 */
export const fromPercentage = (percentage: number, total: number): number => {
  if (Number.isNaN(percentage) || Number.isNaN(total)) return 0;
  return (percentage / 100) * total;
};

/**
 * Generates an array of sequential numbers from 0 up to (length - 1).
 * @example numSequence(5) // [0, 1, 2, 3, 4]
 */
export const numSequence = (length: number): number[] => {
  if (length <= 0) return [];
  return Array.from({ length }, (_, ind) => ind);
};
