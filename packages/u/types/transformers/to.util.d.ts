/**
 * Converts a string into a URL-friendly slug (e.g., "Hello World!" -> "hello-world").
 * Normalizes diacritics and removes invalid characters.
 */
export declare const toSlug: (str: string) => string;
/**
 * Converts camelCase, PascalCase, or space-separated strings into snake_case.
 * @example toSnakeCase("firstName") // "first_name"
 */
export declare const toSnakeCase: (str: string) => string;
/**
 * Converts snake_case, kebab-case, or space-separated strings into camelCase.
 * @example toCamelCase("first_name") // "firstName"
 */
export declare const toCamelCase: (str: string) => string;
/**
 * Collection & Structure Transformations
 */
/**
 * Converts an array of objects into a key-value object map based on a specified property.
 * @example toDictionary(users, "id") // { "1": { id: "1", name: "Alice" } }
 */
export declare const toDictionary: <T extends Record<string, any>, K extends keyof T>(array: T[], key: K) => Record<string | number, T>;
/**
 * Groups an array of items into an object indexed by the string/number returned by the accessor function.
 * @example toGrouped(users, user => user.role) // { admin: [...], guest: [...] }
 */
export declare const toGrouped: <T>(array: T[], getKey: (item: T) => string | number) => Record<string | number, T[]>;
/**
 * Converts a plain JavaScript object into a native ES6 Map instance.
 */
export declare const toMap: <K extends string | number | symbol, V>(obj: Record<K, V>) => Map<K, V>;
/**
 * Value & Type Conversions
 */
/**
 * Converts a flat record object into a cross-runtime URLSearchParams object.
 * Arrays in values are appended as repetitive keys.
 * @example toSearchParams({ page: 1, tags: ["a", "b"] }).toString() // "page=1&tags=a&tags=b"
 */
export declare const toSearchParams: (params: Record<string, any>) => URLSearchParams;
