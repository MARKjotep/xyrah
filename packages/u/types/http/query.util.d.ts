/**
 * Converts an object into a URL-encoded query string.
 *
 * `undefined`, `null` and empty-string values are omitted; arrays become
 * repeated keys (`tags=a&tags=b`).
 *
 * @example buildQueryString({ search: "test", tags: ["a", "b"], page: 1 })
 * // "search=test&tags=a&tags=b&page=1"
 */
export declare const buildQueryString: (params: Record<string, any>) => string;
/**
 * Parses a query string, a leading `?query`, or a full URL into an object.
 * Repeated parameters become arrays.
 *
 * @example parseQueryString("?page=1&status=active&tag=js&tag=ts")
 * // { page: "1", status: "active", tag: ["js", "ts"] }
 */
export declare const parseQueryString: (queryString: string) => Record<string, string | string[]>;
