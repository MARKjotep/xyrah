/**
 * Safely appends query parameters to a URL or path, keeping any `#fragment`
 * at the end.
 *
 * @example buildUrl("https://api.example.com/users", { page: 1, limit: 10 })
 * // "https://api.example.com/users?page=1&limit=10"
 * @example buildUrl("/search#top", { q: "js" }) // "/search?q=js#top"
 */
export declare const buildUrl: (baseUrl: string, params?: Record<string, any>) => string;
/**
 * Joins URL path segments, normalizing duplicate slashes at the boundaries.
 * Protocol-only first segments such as `"https://"` are preserved and a
 * leading root slash is kept.
 *
 * @example joinPaths("https://api.example.com/", "/v1/", "users/")
 * // "https://api.example.com/v1/users"
 * @example joinPaths("https://", "api.example.com", "v1")
 * // "https://api.example.com/v1"
 */
export declare const joinPaths: (...paths: string[]) => string;
/**
 * Checks whether a string is an absolute HTTP or HTTPS URL with a host.
 *
 * @example isAbsoluteUrl("https://example.com") // true
 * @example isAbsoluteUrl("/api/users") // false
 */
export declare const isAbsoluteUrl: (url: string) => boolean;
