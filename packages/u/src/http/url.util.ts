import { buildQueryString } from "./query.util";

/**
 * Safely appends query parameters to a URL or path, keeping any `#fragment`
 * at the end.
 *
 * @example buildUrl("https://api.example.com/users", { page: 1, limit: 10 })
 * // "https://api.example.com/users?page=1&limit=10"
 * @example buildUrl("/search#top", { q: "js" }) // "/search?q=js#top"
 */
export const buildUrl = (
  baseUrl: string,
  params?: Record<string, any>,
): string => {
  if (!baseUrl) return "";
  if (!params || Object.keys(params).length === 0) return baseUrl;

  const queryString = buildQueryString(params);
  if (!queryString) return baseUrl;

  const hashIndex = baseUrl.indexOf("#");
  const base = hashIndex === -1 ? baseUrl : baseUrl.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : baseUrl.slice(hashIndex);

  let separator = "?";
  if (base.includes("?")) {
    separator = base.endsWith("?") || base.endsWith("&") ? "" : "&";
  }

  return `${base}${separator}${queryString}${fragment}`;
};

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
export const joinPaths = (...paths: string[]): string => {
  const parts = paths.map((path) => path.trim());
  if (parts.length === 0) return "";

  const firstRaw = parts.shift() ?? "";
  let result: string;

  if (/^[a-z][a-z0-9+.-]*:\/\/$/i.test(firstRaw)) {
    // Keep "scheme://" intact; the next part continues immediately.
    result = firstRaw;
  } else {
    const trimmed = firstRaw.replace(/\/+$/, "");
    result = trimmed === "" && firstRaw.startsWith("/") ? "/" : trimmed;
  }

  for (const part of parts) {
    const segment = part.replace(/^\/+|\/+$/g, "");
    if (!segment) continue;

    if (!result) {
      result = segment;
    } else if (result.endsWith("/")) {
      result += segment;
    } else {
      result += `/${segment}`;
    }
  }

  return result;
};

/**
 * Checks whether a string is an absolute HTTP or HTTPS URL with a host.
 *
 * @example isAbsoluteUrl("https://example.com") // true
 * @example isAbsoluteUrl("/api/users") // false
 */
export const isAbsoluteUrl = (url: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
};
