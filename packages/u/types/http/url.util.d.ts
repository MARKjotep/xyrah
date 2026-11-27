/**
 * Safely constructs a full URL string with query parameters without breaking on trailing slashes.
 *
 * @param baseUrl - The base endpoint URL or relative path
 * @param params - Key-value pair object of query parameters
 * @returns Fully formatted URL string
 *
 * @example buildUrl("https://api.example.com/users", { page: 1, limit: 10 })
 * // "https://api.example.com/users?page=1&limit=10"
 */
export declare const buildUrl: (baseUrl: string, params?: Record<string, any>) => string;
/**
 * Safely joins URL paths, handling leading and trailing slashes correctly.
 *
 * @example joinPaths("https://api.example.com/", "/v1/", "users/")
 * // "https://api.example.com/v1/users"
 */
export declare const joinPaths: (...paths: string[]) => string;
/**
 * Checks whether a given string is a valid absolute URL (http or https).
 *
 * @example isAbsoluteUrl("https://example.com") // true
 * @example isAbsoluteUrl("/api/users") // false
 */
export declare const isAbsoluteUrl: (url: string) => boolean;
