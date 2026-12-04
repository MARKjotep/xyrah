/**
 * Restricts a number to an inclusive minimum and maximum range.
 *
 * @example clamp(150, 0, 100) // 100
 * @example clamp(-10, 0, 100) // 0
 */
export declare const clamp: (val: number, min: number, max: number) => number;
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
export declare const roundTo: (val: number, decimals?: number) => number;
/**
 * Checks whether a numeric value falls inclusively within a range.
 *
 * @example inRange(5, 1, 10) // true
 * @example inRange(15, 1, 10) // false
 */
export declare const inRange: (val: number, min: number, max: number) => boolean;
/**
 * Linear interpolation between two values for a ratio `t` (clamped to 0–1).
 *
 * @example lerp(0, 100, 0.5) // 50
 */
export declare const lerp: (start: number, end: number, t: number) => number;
/**
 * Calculates `value` as a percentage of `total`. Returns `0` when `total` is
 * zero or either input is `NaN`.
 *
 * @example toPercentage(25, 200) // 12.5
 */
export declare const toPercentage: (value: number, total: number, decimals?: number) => number;
/**
 * Returns the value that is `percentage`% of `total`.
 *
 * @example fromPercentage(15, 200) // 30 (15% of 200)
 */
export declare const fromPercentage: (percentage: number, total: number) => number;
/**
 * Generates `[0, 1, …, length - 1]`. Non-positive or non-finite lengths return
 * an empty array.
 *
 * @example numSequence(5) // [0, 1, 2, 3, 4]
 */
export declare const numSequence: (length: number) => number[];
