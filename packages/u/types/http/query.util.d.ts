/**
 * Converts an object into a URL-encoded query string.
 * Omits undefined, null, or empty values, and handles arrays appropriately.
 *
 * @example buildQueryString({ search: "test", tags: ["a", "b"], page: 1 })
 * // "search=test&tags=a&tags=b&page=1"
 */
export declare const buildQueryString: (params: Record<string, any>) => string;
/**
 * Parses a query string or full URL into a key-value object representation.
 * Automatically casts array keys and converts repeated parameters to arrays.
 *
 * @example parseQueryString("?page=1&status=active&tag=js&tag=ts")
 * // { page: "1", status: "active", tag: ["js", "ts"] }
 */
export declare const parseQueryString: (queryString: string) => Record<string, string | string[]>;
