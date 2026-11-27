import { buildQueryString } from "./query.util";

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
export const buildUrl = (
  baseUrl: string,
  params?: Record<string, any>,
): string => {
  if (!baseUrl) return "";
  if (!params || Object.keys(params).length === 0) return baseUrl;

  const queryString = buildQueryString(params);
  if (!queryString) return baseUrl;

  const separator = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${separator}${queryString}`;
};

/**
 * Safely joins URL paths, handling leading and trailing slashes correctly.
 *
 * @example joinPaths("https://api.example.com/", "/v1/", "users/")
 * // "https://api.example.com/v1/users"
 */
export const joinPaths = (...paths: string[]): string => {
  return paths
    .map((path, index) => {
      if (index === 0) {
        return path.replace(/\/+$|^\s+/g, "");
      }
      return path.trim().replace(/^\/+|\/+$/g, "");
    })
    .filter(Boolean)
    .join("/");
};

/**
 * Checks whether a given string is a valid absolute URL (http or https).
 *
 * @example isAbsoluteUrl("https://example.com") // true
 * @example isAbsoluteUrl("/api/users") // false
 */
export const isAbsoluteUrl = (url: string): boolean => {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
};
