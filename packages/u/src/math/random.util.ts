import { clamp } from "./calc.util";

/**
 * Returns a boolean probability outcome based on a percentage chance (0 to 100).
 *
 * @param percentageChance - Probability percentage (e.g. 75 for 75% chance)
 * @example chance(75) // true 75% of the time
 */
export const chance = (percentageChance: number): boolean => {
  return Math.random() * 100 < clamp(percentageChance, 0, 100);
};

/**
 * Generates an integer falling inclusively between a minimum and maximum range.
 * If only one bound is provided, generates a number between 0 and that value.
 * Optionally re-rolls until the result differs from the `previous` value.
 *
 * @example randomInt(5) // Integer between 0 and 5
 * @example randomInt(1, 10, 3) // Integer between 1 and 10, but not 3
 */
export const randomInt = (
  minOrMax: number,
  maxOrPrevious?: number,
  previous?: number,
): number => {
  let min: number;
  let max: number;
  let exclude = previous;

  // Handle flexible signature: randomInt(max, previous?) vs randomInt(min, max, previous?)
  if (typeof maxOrPrevious !== "number") {
    min = 0;
    max = minOrMax;
  } else if (
    previous === undefined &&
    (maxOrPrevious < minOrMax || maxOrPrevious > minOrMax)
  ) {
    // If 2 args are passed, check if the 2nd arg was meant as 'previous' or 'max'
    // Defaulting standard 2-arg usage to min/max range
    min = minOrMax;
    max = maxOrPrevious;
  } else {
    min = minOrMax;
    max = maxOrPrevious;
  }

  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));

  if (low === high && low === exclude) {
    throw new Error("Cannot exclude the only available number in the range.");
  }

  let result: number;
  do {
    result = Math.floor(Math.random() * (high - low + 1)) + low;
  } while (result === exclude);

  return result;
};

// ---  ---------------------------------------------------------------

/**
 * Generates a floating-point number between a minimum and maximum range.
 * If only one bound is provided, generates a float between 0 and that value.
 * Optionally re-rolls until the result differs from the `previous` value.
 *
 * @example randomFloat(5.5) // Float between 0 and 5.5
 * @example randomFloat(1.5, 10.5, 3.2) // Float between 1.5 and 10.5, but not 3.2
 */
export const randomFloat = (
  minOrMax: number,
  maxOrPrevious?: number,
  previous?: number,
): number => {
  let min: number;
  let max: number;
  let exclude = previous;

  // Handle flexible signature: randomFloat(max, previous?) vs randomFloat(min, max, previous?)
  if (typeof maxOrPrevious !== "number") {
    min = 0;
    max = minOrMax;
  } else {
    min = minOrMax;
    max = maxOrPrevious;
  }

  const low = Math.min(min, max);
  const high = Math.max(min, max);

  if (low === high && low === exclude) {
    throw new Error("Cannot exclude the only available value in the range.");
  }

  let result: number;
  do {
    result = Math.random() * (high - low) + low;
  } while (result === exclude);

  return result;
};
