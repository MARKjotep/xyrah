/**
 * Normalizes Fetch `Headers`, Node incoming header objects, or plain records
 * into a lowercase `Record<string, string>`.
 *
 * Array values (such as Node's `set-cookie`) are joined with `", "`.
 *
 * @example parseHeaders(response.headers)
 */
export const parseHeaders = (
  headers: Headers | Record<string, any> | null | undefined,
): Record<string, string> => {
  const result: Record<string, string> = {};
  if (!headers) return result;

  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }

  if (typeof headers === "object") {
    for (const [key, value] of Object.entries(headers)) {
      if (value === undefined || value === null) continue;
      result[key.toLowerCase()] = Array.isArray(value)
        ? value.join(", ")
        : String(value);
    }
  }

  return result;
};

/**
 * Checks whether a `Content-Type` value represents JSON.
 *
 * Accepts the standard `application/json`, vendor `+json` types
 * (`application/ld+json`) and `text/json`, with or without parameters.
 *
 * @example isJsonContentType("application/json; charset=utf-8") // true
 * @example isJsonContentType("application/ld+json") // true
 * @example isJsonContentType("text/plain") // false
 */
export const isJsonContentType = (
  contentType: string | Headers | null | undefined,
): boolean => {
  if (!contentType) return false;

  const headerValue =
    typeof Headers !== "undefined" && contentType instanceof Headers
      ? (contentType.get("content-type") ?? "")
      : String(contentType);

  return /(?:application\/(?:[a-z0-9.!#$%&'*+\-.^_`|~]+\+)?json|text\/json)\b/i.test(
    headerValue,
  );
};
