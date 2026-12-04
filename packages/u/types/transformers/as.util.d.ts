/**
 * Ensures a value is returned as an array. Existing arrays are returned as-is;
 * any other value (including `null`/`undefined`) is wrapped.
 *
 * @example asArray("foo") // ["foo"]
 * @example asArray(["foo"]) // ["foo"]
 */
export declare const asArray: <X>(a: X | X[]) => X[];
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
export declare const asNumber: (a: any, fallback?: number) => number;
/**
 * Coerces any value into its standard JavaScript boolean equivalent
 * (`Boolean(value)`), so `"false"` and `"0"` are truthy.
 *
 * @example asBool("hello") // true
 * @example asBool(0) // false
 */
export declare const asBool: (a: any) => boolean;
/**
 * Safely coerces a value to a string, returning `fallback` for `null` and
 * `undefined`.
 *
 * @example asString(123) // "123"
 * @example asString(null, "N/A") // "N/A"
 */
export declare const asString: (a: any, fallback?: string) => string;
/**
 * Coerces a value to a trimmed string.
 *
 * @example asTrimmedString("  hello  ") // "hello"
 */
export declare const asTrimmedString: (a: any, fallback?: string) => string;
/**
 * Coerces a value to a lowercased string.
 *
 * @example asLowerCase("ADMIN") // "admin"
 */
export declare const asLowerCase: (a: any) => string;
/**
 * Parses a value into an integer using the given radix (default 10).
 *
 * @example asInt("42.8") // 42
 * @example asInt("bad", 10, -1) // -1
 */
export declare const asInt: (a: any, radix?: number, fallback?: number) => number;
/**
 * Parses a value into a floating-point number.
 *
 * @example asFloat("3.14159") // 3.14159
 */
export declare const asFloat: (a: any, fallback?: number) => number;
/**
 * Coerces a value to a number clamped between `min` and `max` (inclusive).
 *
 * @example asBoundedNumber(150, 0, 100) // 100
 * @example asBoundedNumber(-5, 0, 100) // 0
 */
export declare const asBoundedNumber: (a: any, min: number, max: number, fallback?: number) => number;
/**
 * Parses a value into a valid `Date`. Returns `fallback` for nullish, empty or
 * invalid input.
 *
 * @example asDate("2026-08-22") // Date object
 * @example asDate("invalid-date") // null
 */
export declare const asDate: (a: any, fallback?: Date | null) => Date | null;
/**
 * Ensures the value is a non-null, non-array object. Class instances pass
 * through; primitives and arrays return `fallback`.
 *
 * @example asObject({ key: "val" }) // { key: "val" }
 * @example asObject(null, {}) // {}
 */
export declare const asObject: <T extends object>(a: any, fallback?: T) => T;
/**
 * Wraps or returns an `ES6 Set`.
 *
 * @example asSet([1, 2, 2, 3]) // Set(3) { 1, 2, 3 }
 */
export declare const asSet: <T>(a: T | T[] | Set<T>) => Set<T>;
/**
 * Safely parses a JSON string, returning `fallback` on syntax errors.
 *
 * @example asJson<User>('{"id": 1}', null) // { id: 1 }
 * @example asJson("invalid json", {}) // {}
 */
export declare const asJson: <T>(a: string, fallback?: T | null) => T | null;
