/**
 * Returns a boolean probability outcome based on a percentage chance (0 to 100).
 *
 * @param percentageChance - Probability percentage (e.g. 75 for 75% chance)
 * @example chance(75) // true 75% of the time
 */
export declare const chance: (percentageChance: number) => boolean;
/**
 * Generates an integer falling inclusively between a minimum and maximum range.
 * If only one bound is provided, generates a number between 0 and that value.
 * Optionally re-rolls until the result differs from the `previous` value.
 *
 * @example randomInt(5) // Integer between 0 and 5
 * @example randomInt(1, 10, 3) // Integer between 1 and 10, but not 3
 */
export declare const randomInt: (minOrMax: number, maxOrPrevious?: number, previous?: number) => number;
/**
 * Generates a floating-point number between a minimum and maximum range.
 * If only one bound is provided, generates a float between 0 and that value.
 * Optionally re-rolls until the result differs from the `previous` value.
 *
 * @example randomFloat(5.5) // Float between 0 and 5.5
 * @example randomFloat(1.5, 10.5, 3.2) // Float between 1.5 and 10.5, but not 3.2
 */
export declare const randomFloat: (minOrMax: number, maxOrPrevious?: number, previous?: number) => number;
