/**
 * Type guard that checks whether a value matches one of the provided allowed options.
 * Narrows the TypeScript type to the union of allowed values.
 * @example
 * const role = "admin";
 * if (isOneOf(role, ["admin", "editor"] as const)) { ... }
 */
export declare const isOneOf: <T>(val: unknown, options: readonly T[]) => val is T;
/**
 * Checks if two values are shallowly equal (arrays, objects, or primitive values).
 * @example isShallowEqual({ a: 1 }, { a: 1 }) // true
 */
export declare const isShallowEqual: (a: any, b: any) => boolean;
