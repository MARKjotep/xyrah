/**
 * Runtime Boundary & Value Guards
 */
/**
 * Asserts that a value is neither null nor undefined, narrowing its type.
 * Throws a TypeError if the assertion fails.
 * @example ensureDefined(apiKey, "API key must be configured")
 */
export declare function ensureDefined<T>(val: T | null | undefined, message?: string): asserts val is T;
/**
 * Asserts that a string, array, or collection is non-empty.
 * Throws an Error if the input is null, undefined, or empty.
 * @example ensureNonEmpty(items, "Items array cannot be empty")
 */
export declare const ensureNonEmpty: <T extends {
    length: number;
} | {
    size: number;
}>(val: T | null | undefined, message?: string) => T;
/**
 * Ensures a value is returned as an Array, throwing an error if the input is not array-like or convertible.
 * @example ensureArray(data, "Response data must be an array")
 */
export declare const ensureArray: <T>(val: T | T[] | null | undefined, message?: string) => T[];
/**
 * Type & Bounds Validation Guards
 */
/**
 * Validates that a string is valid JSON before returning the parsed structure.
 * Throws a SyntaxError with a clean message if string fails parsing.
 * @example const config = ensureJson<Config>(jsonString, "Invalid config JSON")
 */
export declare const ensureJson: <T>(jsonString: string, message?: string) => T;
/**
 * Validates that a number falls within inclusive min/max boundary constraints.
 * Returns the validated number or throws a RangeError.
 * @example ensureRange(percentage, 0, 100, "Percentage out of bounds")
 */
export declare const ensureRange: (num: number, min: number, max: number, message?: string) => number;
/**
 * Asserts that an object contains a specified property key.
 * Throws a ReferenceError if the key is missing from the target object.
 * @example ensureKey(payload, "userId", "Payload missing required field: userId")
 */
export declare function ensureKey<T extends object, K extends PropertyKey>(obj: T | null | undefined, key: K, message?: string): asserts obj is T & Record<K, unknown>;
