/**
 * Runtime Boundary & Value Guards
 */

/**
 * Asserts that a value is neither null nor undefined, narrowing its type.
 * Throws a TypeError if the assertion fails.
 * @example ensureDefined(apiKey, "API key must be configured")
 */
export function ensureDefined<T>(
  val: T | null | undefined,
  message = "Expected value to be defined, but received null or undefined",
): asserts val is T {
  if (val === null || val === undefined) {
    throw new TypeError(message);
  }
}

/**
 * Asserts that a string, array, or collection is non-empty.
 * Throws an Error if the input is null, undefined, or empty.
 * @example ensureNonEmpty(items, "Items array cannot be empty")
 */
export const ensureNonEmpty = <T extends { length: number } | { size: number }>(
  val: T | null | undefined,
  message = "Expected value to be non-empty",
): T => {
  if (val === null || val === undefined) {
    throw new Error(message);
  }

  const length = "length" in val ? val.length : "size" in val ? val.size : 0;
  if (length === 0) {
    throw new Error(message);
  }

  return val;
};

/**
 * Ensures a value is returned as an Array, throwing an error if the input is not array-like or convertible.
 * @example ensureArray(data, "Response data must be an array")
 */
export const ensureArray = <T>(
  val: T | T[] | null | undefined,
  message = "Expected value to be an array",
): T[] => {
  if (val === null || val === undefined) {
    throw new TypeError(message);
  }
  if (Array.isArray(val)) return val;
  return [val];
};

/**
 * Type & Bounds Validation Guards
 */

/**
 * Validates that a string is valid JSON before returning the parsed structure.
 * Throws a SyntaxError with a clean message if string fails parsing.
 * @example const config = ensureJson<Config>(jsonString, "Invalid config JSON")
 */
export const ensureJson = <T>(
  jsonString: string,
  message = "Invalid JSON string provided",
): T => {
  try {
    return JSON.parse(jsonString) as T;
  } catch {
    throw new SyntaxError(message);
  }
};

/**
 * Validates that a number falls within inclusive min/max boundary constraints.
 * Returns the validated number or throws a RangeError.
 * @example ensureRange(percentage, 0, 100, "Percentage out of bounds")
 */
export const ensureRange = (
  num: number,
  min: number,
  max: number,
  message?: string,
): number => {
  if (typeof num !== "number" || Number.isNaN(num) || num < min || num > max) {
    throw new RangeError(
      message ?? `Value ${num} is out of expected range [${min}, ${max}]`,
    );
  }
  return num;
};

/**
 * Asserts that an object contains a specified property key.
 * Throws a ReferenceError if the key is missing from the target object.
 * @example ensureKey(payload, "userId", "Payload missing required field: userId")
 */
export function ensureKey<T extends object, K extends PropertyKey>(
  obj: T | null | undefined,
  key: K,
  message?: string,
): asserts obj is T & Record<K, unknown> {
  if (
    obj === null ||
    typeof obj !== "object" ||
    !Object.prototype.hasOwnProperty.call(obj, key)
  ) {
    throw new ReferenceError(
      message ??
        `Required property key "${String(key)}" is missing from object`,
    );
  }
}
