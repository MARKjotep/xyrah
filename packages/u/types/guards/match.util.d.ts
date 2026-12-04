/**
 * Type guard that checks whether a value matches one of the provided allowed
 * options. Narrows the TypeScript type to the union of allowed values.
 *
 * @example
 * const role = "admin";
 * if (isOneOf(role, ["admin", "editor"] as const)) { ... }
 */
export declare const isOneOf: <T>(val: unknown, options: readonly T[]) => val is T;
/**
 * Shallow equality for primitives, arrays, plain objects and the common
 * built-ins (`Date`, `RegExp`, `Map`, `Set`).
 *
 * Nested objects are compared by reference. Values with different prototypes
 * are never equal.
 *
 * @example isShallowEqual({ a: 1 }, { a: 1 }) // true
 * @example isShallowEqual([1, 2], [1, 2]) // true
 */
export declare const isShallowEqual: (a: any, b: any) => boolean;
