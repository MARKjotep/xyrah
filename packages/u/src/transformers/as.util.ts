import { isArray } from "../guards/is.util";

/**
 * Ensures a value is returned as an array. Existing arrays are returned as-is;
 * any other value (including `null`/`undefined`) is wrapped.
 *
 * @example asArray("foo") // ["foo"]
 * @example asArray(["foo"]) // ["foo"]
 */
export const asArray = <X>(a: X | X[]): X[] => (isArray(a) ? (a as X[]) : [a]);

/**
 * Coerces a value to a number.
 *
 * `null`, `undefined`, empty strings, non-numeric strings and non-finite
 * results return `fallback` instead of silently becoming `0`. Booleans still
 * coerce to `1`/`0`.
 *
 * @example asNumber("123") // 123
 * @example asNumber("invalid", 0) // 0
 * @example asNumber(null, 5) // 5
 */
export const asNumber = (a: any, fallback = 0): number => {
  if (a === null || a === undefined) return fallback;
  if (typeof a === "string" && a.trim() === "") return fallback;
  const num = Number(a);
  return Number.isFinite(num) ? num : fallback;
};

/**
 * Coerces any value into its standard JavaScript boolean equivalent
 * (`Boolean(value)`), so `"false"` and `"0"` are truthy.
 *
 * @example asBool("hello") // true
 * @example asBool(0) // false
 */
export const asBool = (a: any): boolean => Boolean(a);

/**
 * Safely coerces a value to a string, returning `fallback` for `null` and
 * `undefined`.
 *
 * @example asString(123) // "123"
 * @example asString(null, "N/A") // "N/A"
 */
export const asString = (a: any, fallback = ""): string =>
  a === null || a === undefined ? fallback : String(a);

/**
 * Coerces a value to a trimmed string.
 *
 * @example asTrimmedString("  hello  ") // "hello"
 */
export const asTrimmedString = (a: any, fallback = ""): string =>
  asString(a, fallback).trim();

/**
 * Coerces a value to a lowercased string.
 *
 * @example asLowerCase("ADMIN") // "admin"
 */
export const asLowerCase = (a: any): string => asString(a).toLowerCase();

/**
 * Parses a value into an integer using the given radix (default 10).
 *
 * @example asInt("42.8") // 42
 * @example asInt("bad", 10, -1) // -1
 */
export const asInt = (a: any, radix = 10, fallback = 0): number => {
  const parsed = parseInt(a, radix);
  return Number.isNaN(parsed) ? fallback : parsed;
};

/**
 * Parses a value into a floating-point number.
 *
 * @example asFloat("3.14159") // 3.14159
 */
export const asFloat = (a: any, fallback = 0): number => {
  const parsed = parseFloat(a);
  return Number.isNaN(parsed) ? fallback : parsed;
};

/**
 * Coerces a value to a number clamped between `min` and `max` (inclusive).
 *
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
 * Parses a value into a valid `Date`. Returns `fallback` for nullish, empty or
 * invalid input.
 *
 * @example asDate("2026-08-22") // Date object
 * @example asDate("invalid-date") // null
 */
export const asDate = (a: any, fallback: Date | null = null): Date | null => {
  if (a === null || a === undefined || a === "") return fallback;
  const date = new Date(a);
  return Number.isNaN(date.getTime()) ? fallback : date;
};

/**
 * Ensures the value is a non-null, non-array object. Class instances pass
 * through; primitives and arrays return `fallback`.
 *
 * @example asObject({ key: "val" }) // { key: "val" }
 * @example asObject(null, {}) // {}
 */
export const asObject = <T extends object>(a: any, fallback: T = {} as T): T =>
  a && typeof a === "object" && !Array.isArray(a) ? (a as T) : fallback;

/**
 * Wraps or returns an `ES6 Set`.
 *
 * @example asSet([1, 2, 2, 3]) // Set(3) { 1, 2, 3 }
 */
export const asSet = <T>(a: T | T[] | Set<T>): Set<T> =>
  a instanceof Set ? a : new Set(asArray(a));

/**
 * Safely parses a JSON string, returning `fallback` on syntax errors.
 *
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
