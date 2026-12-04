/**
 * Converts an object into a URL-encoded query string.
 *
 * `undefined`, `null` and empty-string values are omitted; arrays become
 * repeated keys (`tags=a&tags=b`).
 *
 * @example buildQueryString({ search: "test", tags: ["a", "b"], page: 1 })
 * // "search=test&tags=a&tags=b&page=1"
 */
export const buildQueryString = (params: Record<string, any>): string => {
  if (!params || typeof params !== "object") return "";

  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== "") {
          searchParams.append(key, String(item));
        }
      }
    } else {
      searchParams.set(key, String(value));
    }
  }

  return searchParams.toString();
};

/**
 * Parses a query string, a leading `?query`, or a full URL into an object.
 * Repeated parameters become arrays.
 *
 * @example parseQueryString("?page=1&status=active&tag=js&tag=ts")
 * // { page: "1", status: "active", tag: ["js", "ts"] }
 */
export const parseQueryString = (
  queryString: string,
): Record<string, string | string[]> => {
  if (!queryString) return {};

  let query = queryString.trim();
  const questionMark = query.indexOf("?");
  if (questionMark !== -1) query = query.slice(questionMark + 1);

  const hash = query.indexOf("#");
  if (hash !== -1) query = query.slice(0, hash);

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
