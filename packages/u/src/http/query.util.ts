/**
 * Converts an object into a URL-encoded query string.
 * Omits undefined, null, or empty values, and handles arrays appropriately.
 *
 * @example buildQueryString({ search: "test", tags: ["a", "b"], page: 1 })
 * // "search=test&tags=a&tags=b&page=1"
 */
export const buildQueryString = (params: Record<string, any>): string => {
  if (!params || typeof params !== "object") return "";

  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;

    if (Array.isArray(value)) {
      value.forEach((val) => {
        if (val !== undefined && val !== null && val !== "") {
          searchParams.append(key, String(val));
        }
      });
    } else {
      searchParams.set(key, String(value));
    }
  });

  return searchParams.toString();
};

/**
 * Parses a query string or full URL into a key-value object representation.
 * Automatically casts array keys and converts repeated parameters to arrays.
 *
 * @example parseQueryString("?page=1&status=active&tag=js&tag=ts")
 * // { page: "1", status: "active", tag: ["js", "ts"] }
 */
export const parseQueryString = (
  queryString: string,
): Record<string, string | string[]> => {
  if (!queryString) return {};

  const query = queryString.includes("?")
    ? (queryString.split("?")[1] ?? "")
    : queryString;

  const searchParams = new URLSearchParams(query);
  const result: Record<string, string | string[]> = {};

  searchParams.forEach((value, key) => {
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      const existing = result[key];
      if (Array.isArray(existing)) {
        existing.push(value);
      } else if (typeof existing === "string") {
        result[key] = [existing, value];
      }
    } else {
      result[key] = value;
    }
  });

  return result;
};
