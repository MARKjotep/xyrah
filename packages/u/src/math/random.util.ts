import { clamp } from "./calc.util";

/**
 * Returns `true` with the given percentage probability (0–100). Values outside
 * the range are clamped; `NaN` behaves like `0`.
 *
 * @param percentageChance - Probability percentage (e.g. `75` for a 75% chance)
 * @example chance(75) // true about 75% of the time
 */
export const chance = (percentageChance: number): boolean => {
  if (!Number.isFinite(percentageChance)) return false;
  return Math.random() * 100 < clamp(percentageChance, 0, 100);
};

/**
 * Generates an integer between `0` and `max` (inclusive).
 */
export function randomInt(max: number): number;
/**
 * Generates an integer between `min` and `max` (inclusive).
 */
export function randomInt(min: number, max: number): number;
/**
 * Generates an integer between `min` and `max` (inclusive), re-rolling while the
 * result equals `previous`.
 */
export function randomInt(min: number, max: number, previous: number): number;
export function randomInt(
  minOrMax: number,
  maxOrPrevious?: number,
  previous?: number,
): number {
  let min: number;
  let max: number;
  let exclude: number | undefined;

  if (maxOrPrevious === undefined) {
    min = 0;
    max = minOrMax;
  } else {
    min = minOrMax;
    max = maxOrPrevious;
    exclude = previous;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new RangeError("randomInt requires finite bounds");
  }

  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));

  if (low > high) {
    throw new RangeError(
      `randomInt has no integer in range [${min}, ${max}]`,
    );
  }

  if (low === high) {
    if (low === exclude) {
      throw new RangeError(
        "Cannot exclude the only available integer in the range.",
      );
    }
    return low;
  }

  let result: number;
  do {
    result = Math.floor(Math.random() * (high - low + 1)) + low;
  } while (result === exclude);

  return result;
}

/**
 * Generates a float between `0` and `max` (`max` exclusive).
 */
export function randomFloat(max: number): number;
/**
 * Generates a float between `min` and `max` (`max` exclusive).
 */
export function randomFloat(min: number, max: number): number;
/**
 * Generates a float between `min` and `max`, re-rolling while the result equals
 * `previous`.
 */
export function randomFloat(min: number, max: number, previous: number): number;
export function randomFloat(
  minOrMax: number,
  maxOrPrevious?: number,
  previous?: number,
): number {
  let min: number;
  let max: number;
  let exclude: number | undefined;

  if (maxOrPrevious === undefined) {
    min = 0;
    max = minOrMax;
  } else {
    min = minOrMax;
    max = maxOrPrevious;
    exclude = previous;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new RangeError("randomFloat requires finite bounds");
  }

  const low = Math.min(min, max);
  const high = Math.max(min, max);

  if (low === high) {
    if (low === exclude) {
      throw new RangeError(
        "Cannot exclude the only available value in the range.",
      );
    }
    return low;
  }

  let result: number;
  do {
    result = Math.random() * (high - low) + low;
  } while (result === exclude);

  return result;
}
