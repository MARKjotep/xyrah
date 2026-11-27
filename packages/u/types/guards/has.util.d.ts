/**
 * Property & Structural Assertions
 */
/**
 * Type-safe check to determine if an object contains an explicit key.
 * Serves as a TypeScript guard narrowing the object type.
 * @example hasKey({ a: 1 }, "a") // true
 */
export declare const hasKey: <T extends object, K extends PropertyKey>(obj: T, key: K) => obj is T & Record<K, unknown>;
/**
 * Safely checks if a nested path exists within an object structure without throwing type errors.
 * Accepts dot notation or path arrays.
 * @example hasPath(user, "address.city") // true
 * @example hasPath(user, ["settings", "theme"]) // false
 */
export declare const hasPath: (obj: any, path: string | (string | number)[]) => boolean;
/**
 * Checks whether a value is non-empty.
 * Returns false for null, undefined, empty strings, empty arrays, empty Sets/Maps, or empty objects.
 * @example hasValue("") // false
 * @example hasValue([1]) // true
 */
export declare const hasValue: (val: any) => boolean;
/**
 * Collection & Content Checks
 */
/**
 * Checks if an array, string, Map, or Set contains a target item.
 * Works uniformly across strings and iterable structures.
 * @example hasItem([1, 2, 3], 2) // true
 * @example hasItem("hello", "ell") // true
 */
export declare const hasItem: <T>(collection: Iterable<T> | string | null | undefined, target: any) => boolean;
/**
 * Checks if an array contains all specified target elements.
 * @example hasAll([1, 2, 3], [1, 2]) // true
 */
export declare const hasAll: <T>(array: T[], targets: T[]) => boolean;
/**
 * Checks if an array contains at least one of the specified target elements.
 * @example hasAny([1, 2, 3], [3, 4, 5]) // true
 */
export declare const hasAny: <T>(array: T[], targets: T[]) => boolean;
/**
 * Checks whether an array contains duplicate elements.
 * @example hasDuplicates([1, 2, 2, 3]) // true
 */
export declare const hasDuplicates: <T>(array: T[]) => boolean;
