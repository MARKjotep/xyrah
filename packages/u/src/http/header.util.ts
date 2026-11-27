/**
 * Normalizes Fetch API Headers, Node/Express incoming headers objects, or raw string headers into a plain Record object.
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
    Object.entries(headers).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        result[key.toLowerCase()] = Array.isArray(value)
          ? value.join(", ")
          : String(value);
      }
    });
  }

  return result;
};

/**
 * Checks if a content-type header string or Headers instance represents JSON data.
 *
 * @example isJsonContentType("application/json; charset=utf-8") // true
 */
export const isJsonContentType = (
  contentType: string | Headers | null | undefined,
): boolean => {
  if (!contentType) return false;

  const headerVal =
    typeof Headers !== "undefined" && contentType instanceof Headers
      ? (contentType.get("content-type") ?? "")
      : String(contentType);

  return headerVal.toLowerCase().includes("application/json");
};
