/**
 * Checks if a string looks like an email address.
 * This is a pragmatic shape check, not full RFC 5322 validation.
 *
 * @example isEmail("test@example.com") // true
 */
export const isEmail = (val: unknown): val is string => {
  if (typeof val !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
};

/**
 * Checks if a string is a valid absolute HTTP or HTTPS URL.
 * Uses the native `URL` constructor for cross-runtime accuracy.
 *
 * @example isUrl("https://example.com") // true
 * @example isUrl("/relative") // false
 */
export const isUrl = (val: unknown): val is string => {
  if (typeof val !== "string") return false;
  try {
    const url = new URL(val);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Checks if a string matches standard RFC 4122 UUID syntax for versions 1–8,
 * including the nil UUID.
 *
 * @example isUuid("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d") // true
 */
export const isUuid = (val: unknown): val is string => {
  if (typeof val !== "string") return false;
  if (val === "00000000-0000-0000-0000-000000000000") return true;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val,
  );
};

/**
 * Checks if a string contains valid JSON without throwing.
 *
 * @example isJson('{"a":1}') // true
 */
export const isJson = (val: unknown): val is string => {
  if (typeof val !== "string") return false;
  try {
    JSON.parse(val);
    return true;
  } catch {
    return false;
  }
};
