/**
 * Returns `true` with the given percentage probability (0–100). Values outside
 * the range are clamped; `NaN` behaves like `0`.
 *
 * @param percentageChance - Probability percentage (e.g. `75` for a 75% chance)
 * @example chance(75) // true about 75% of the time
 */
export declare const chance: (percentageChance: number) => boolean;
/**
 * Generates an integer between `0` and `max` (inclusive).
 */
export declare function randomInt(max: number): number;
/**
 * Generates an integer between `min` and `max` (inclusive).
 */
export declare function randomInt(min: number, max: number): number;
/**
 * Generates an integer between `min` and `max` (inclusive), re-rolling while the
 * result equals `previous`.
 */
export declare function randomInt(min: number, max: number, previous: number): number;
/**
 * Generates a float between `0` and `max` (`max` exclusive).
 */
export declare function randomFloat(max: number): number;
/**
 * Generates a float between `min` and `max` (`max` exclusive).
 */
export declare function randomFloat(min: number, max: number): number;
/**
 * Generates a float between `min` and `max`, re-rolling while the result equals
 * `previous`.
 */
export declare function randomFloat(min: number, max: number, previous: number): number;
