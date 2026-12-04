/**
 * Restricts a number to an inclusive minimum and maximum range.
 *
 * @example clamp(150, 0, 100) // 100
 * @example clamp(-10, 0, 100) // 0
 */
export const clamp = (val: number, min: number, max: number): number => {
  return Math.min(Math.max(val, min), max);
};

/**
 * Rounds a number to a number of decimal places without the usual
 * floating-point artefacts.
 *
 * `NaN` returns `0`; non-finite decimals are treated as `0`; values above 20 are
 * clamped to 20 (beyond `Number` precision). Negative values round to tens,
 * hundreds, and so on.
 *
 * @example roundTo(3.14159, 2) // 3.14
 * @example roundTo(1.005, 2) // 1.01
 */
export const roundTo = (val: number, decimals = 2): number => {
  if (Number.isNaN(val)) return 0;
  if (!Number.isFinite(val)) return val;

  const places = Number.isFinite(decimals)
    ? Math.min(20, Math.trunc(decimals))
    : 0;
  const factor = Math.pow(10, places);
  return Math.round((val + Number.EPSILON) * factor) / factor;
};

/**
 * Checks whether a numeric value falls inclusively within a range.
 *
 * @example inRange(5, 1, 10) // true
 * @example inRange(15, 1, 10) // false
 */
export const inRange = (val: number, min: number, max: number): boolean => {
  return val >= min && val <= max;
};

/**
 * Linear interpolation between two values for a ratio `t` (clamped to 0–1).
 *
 * @example lerp(0, 100, 0.5) // 50
 */
export const lerp = (start: number, end: number, t: number): number => {
  return start + (end - start) * clamp(t, 0, 1);
};

/**
 * Calculates `value` as a percentage of `total`. Returns `0` when `total` is
 * zero or either input is `NaN`.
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
 * Returns the value that is `percentage`% of `total`.
 *
 * @example fromPercentage(15, 200) // 30 (15% of 200)
 */
export const fromPercentage = (percentage: number, total: number): number => {
  if (Number.isNaN(percentage) || Number.isNaN(total)) return 0;
  return (percentage / 100) * total;
};

/**
 * Generates `[0, 1, …, length - 1]`. Non-positive or non-finite lengths return
 * an empty array.
 *
 * @example numSequence(5) // [0, 1, 2, 3, 4]
 */
export const numSequence = (length: number): number[] => {
  if (!Number.isFinite(length) || length <= 0) return [];
  return Array.from({ length: Math.floor(length) }, (_, index) => index);
};
