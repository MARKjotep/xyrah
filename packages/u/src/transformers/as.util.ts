import { isArray } from "../guards/is.util";

/**
 * Ensures a value is returned as an Array.
 * Returns the array directly if already an array, or wraps single elements in a new array.
 * @example asArray("foo") // ["foo"]
 * @example asArray(["foo"]) // ["foo"]
 */
export const asArray = <X>(a: X | X[]): X[] => (isArray(a) ? (a as X[]) : [a]);

/**
 * Coerces a value to a number.
 * Returns the optional fallback value if coercion results in NaN.
 * @example asNumber("123") // 123
 * @example asNumber("invalid", 0) // 0
 */
export const asNumber = (a: any, fallback = 0): number => {
  const num = Number(a);
  return Number.isNaN(num) ? fallback : num;
};

/**
 * Coerces any given value into its standard JavaScript boolean equivalent.
 * @example asBool("hello") // true
 * @example asBool(0) // false
 */
export const asBool = (a: any): boolean => Boolean(a);

/**
 * Safely coerces a value to a string.
 * Returns the specified fallback string when encountering null or undefined.
 * @example asString(123) // "123"
 * @example asString(null, "N/A") // "N/A"
 */
export const asString = (a: any, fallback = ""): string =>
  a === null || a === undefined ? fallback : String(a);

/**
 * Coerces a value to a string and trims leading and trailing whitespace.
 * @example asTrimmedString("  hello  ") // "hello"
 */
export const asTrimmedString = (a: any, fallback = ""): string =>
  asString(a, fallback).trim();

/**
 * Coerces a value to a lowercased string.
 * @example asLowerCase("ADMIN") // "admin"
 */
export const asLowerCase = (a: any): string => asString(a).toLowerCase();

/**
 * Parses a value into an integer using the given radix (default 10).
 * Returns the fallback if parsing fails or yields NaN.
 * @example asInt("42.8") // 42
 * @example asInt("bad", 10, -1) // -1
 */
export const asInt = (a: any, radix = 10, fallback = 0): number => {
  const parsed = parseInt(a, radix);
  return Number.isNaN(parsed) ? fallback : parsed;
};

/**
 * Parses a value into a floating-point number.
 * Returns the fallback value if parsing fails.
 * @example asFloat("3.14159") // 3.14159
 */
export const asFloat = (a: any, fallback = 0): number => {
  const parsed = parseFloat(a);
  return Number.isNaN(parsed) ? fallback : parsed;
};

/**
 * Coerces a value to a number clamped strictly between specified min and max bounds.
 * @example asBoundedNumber(150, 0, 100) // 100
 * @example asBoundedNumber(-5, 0, 100) // 0
 */
export const asBoundedNumber = (
  a: any,
  min: number,
  max: number,
  fallback = min,
): number => {
  const num = asNumber(a, fallback);
  return Math.min(Math.max(num, min), max);
};

/**
 * Attempts to parse a value into a JavaScript Date object.
 * Returns the fallback (default: null) if the date is invalid.
 * @example asDate("2026-08-22") // Date object
 * @example asDate("invalid-date") // null
 */
export const asDate = (a: any, fallback: Date | null = null): Date | null => {
  const date = new Date(a);
  return Number.isNaN(date.getTime()) ? fallback : date;
};

/**
 * Ensures the value is returned as a plain object.
 * Returns the fallback value if input is null, non-object, or an array.
 * @example asObject({ key: "val" }) // { key: "val" }
 * @example asObject(null, {}) // {}
 */
export const asObject = <T extends object>(a: any, fallback: T = {} as T): T =>
  a && typeof a === "object" && !Array.isArray(a) ? (a as T) : fallback;

/**
 * Ensures input is wrapped or returned as an ES6 Set instance.
 * Accepts single items, arrays, or existing sets.
 * @example asSet([1, 2, 2, 3]) // Set(3) { 1, 2, 3 }
 */
export const asSet = <T>(a: T | T[] | Set<T>): Set<T> =>
  a instanceof Set ? a : new Set(asArray(a));

/**
 * Safely attempts to parse a JSON string into its inferred type.
 * Returns the fallback value if parsing throws a SyntaxError.
 * @example asJson<User>('{"id": 1}', null) // { id: 1 }
 * @example asJson("invalid json", {}) // {}
 */
export const asJson = <T>(a: string, fallback: T | null = null): T | null => {
  try {
    return JSON.parse(a) as T;
  } catch {
    return fallback;
  }
};
