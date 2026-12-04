/**
 * Converts a string into a URL-friendly slug (`"Hello World!"` →
 * `"hello-world"`). Diacritics are normalized and invalid characters removed.
 */
export declare const toSlug: (str: string) => string;
/**
 * Converts camelCase, PascalCase, kebab-case or space-separated strings into
 * `snake_case`.
 *
 * @example toSnakeCase("firstName") // "first_name"
 */
export declare const toSnakeCase: (str: string) => string;
/**
 * Converts snake_case, kebab-case or space-separated strings into camelCase.
 * The whole input is lowercased first, so existing capitals are not preserved.
 *
 * @example toCamelCase("first_name") // "firstName"
 */
export declare const toCamelCase: (str: string) => string;
/**
 * Converts an array of objects into an object keyed by one of their properties.
 * Later items win on duplicate keys. Unsafe keys such as `__proto__` are stored
 * as ordinary own properties.
 *
 * @example toDictionary(users, "id") // { "1": { id: "1", name: "Alice" } }
 */
export declare const toDictionary: <T extends Record<string, any>, K extends keyof T>(array: T[], key: K) => Record<string, T>;
/**
 * Groups an array by the string or number returned by `getKey`.
 *
 * @example toGrouped(users, (user) => user.role) // { admin: [...], guest: [...] }
 */
export declare const toGrouped: <T>(array: T[], getKey: (item: T) => string | number) => Record<string, T[]>;
/**
 * Converts a plain object into a native `Map`.
 */
export declare const toMap: <K extends string | number | symbol, V>(obj: Record<K, V>) => Map<K, V>;
/**
 * Converts a flat record into `URLSearchParams`. Array values become repeated
 * keys; `null` and `undefined` values are omitted.
 *
 * @example toSearchParams({ page: 1, tags: ["a", "b"] }).toString()
 * // "page=1&tags=a&tags=b"
 */
export declare const toSearchParams: (params: Record<string, any>) => URLSearchParams;
