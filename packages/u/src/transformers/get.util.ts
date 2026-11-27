/**
 * Nested & Safe Property Retrieval
 */

/**
 * Safely extracts a deeply nested property from an object using a dot-notation string or path array.
 * Returns the fallback value if the property path resolves to undefined or null.
 * @example getNested(user, "address.city", "N/A") // "Quezon City"
 * @example getNested(user, ["settings", "theme"], "light") // "dark"
 */
export const getNested = <T = any>(
  obj: any,
  path: string | (string | number)[],
  fallback: T | null = null,
): T | null => {
  if (obj === null || obj === undefined) return fallback;

  const keys = Array.isArray(path)
    ? path
    : path.split(".").filter((k) => k.length > 0);

  let current = obj;
  for (const key of keys) {
    if (
      current === null ||
      current === undefined ||
      !(key in Object(current))
    ) {
      return fallback;
    }
    current = current[key];
  }

  return current === undefined || current === null ? fallback : (current as T);
};

/**
 * Asserts that a value is non-null and defined before returning it, otherwise throws a specified Error.
 * Useful for runtime boundary assertions (e.g., environment variables, API responses).
 * @example getOrThrow(process.env.API_KEY, "Missing API_KEY environment variable")
 */
export const getOrThrow = <T>(
  val: T | null | undefined,
  errorMessage = "Value is required but was null or undefined",
): T => {
  if (val === null || val === undefined) {
    throw new Error(errorMessage);
  }
  return val;
};

/**
 * Returns a deduplicated copy of an array.
 * Accepts an optional key accessor or string property key for array of objects.
 * @example getUnique([1, 2, 2, 3]) // [1, 2, 3]
 * @example getUnique(users, "id") // Unique users by id
 */
export const getUnique = <T>(
  array: T[],
  key?: keyof T | ((item: T) => any),
): T[] => {
  if (!Array.isArray(array)) return [];
  if (!key) return Array.from(new Set(array));

  const seen = new Set();
  const getKey = typeof key === "function" ? key : (item: T) => item[key];

  return array.filter((item) => {
    const val = getKey(item);
    if (seen.has(val)) return false;
    seen.add(val);
    return true;
  });
};

/**
 * Safely retrieves the first element of an array or returns a fallback if empty or undefined.
 * @example getFirst([10, 20, 30]) // 10
 * @example getFirst([], "empty") // "empty"
 */
export const getFirst = <T>(
  array: T[],
  fallback: T | null = null,
): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  return array[0] ?? fallback;
};

/**
 * Safely retrieves the last element of an array or returns a fallback if empty or undefined.
 * @example getLast([10, 20, 30]) // 30
 * @example getLast([], null) // null
 */
export const getLast = <T>(array: T[], fallback: T | null = null): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  return array[array.length - 1] ?? fallback;
};

/**
 * Returns a random element from an array.
 * @example getRandom([1, 2, 3, 4]) // 3
 */
export const getRandom = <T>(
  array: T[],
  fallback: T | null = null,
): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  const randomIndex = Math.floor(Math.random() * array.length);
  return array[randomIndex] ?? fallback;
};

/**
 * Extracts specific object properties into a new object (pick utility).
 * @example getPick({ a: 1, b: 2, c: 3 }, ["a", "c"]) // { a: 1, c: 3 }
 */
export const getPick = <T extends Record<string, any>, K extends keyof T>(
  obj: T,
  keys: K[],
): Pick<T, K> => {
  const result = {} as Pick<T, K>;
  if (!obj || typeof obj !== "object") return result;

  for (const key of keys) {
    if (key in obj) {
      result[key] = obj[key];
    }
  }
  return result;
};

/**
 * Omits specific object properties and returns a new object (omit utility).
 * @example getOmit({ a: 1, b: 2, c: 3 }, ["b"]) // { a: 1, c: 3 }
 */
export const getOmit = <T extends Record<string, any>, K extends keyof T>(
  obj: T,
  keys: K[],
): Omit<T, K> => {
  const result = { ...obj };
  if (!obj || typeof obj !== "object") return result as Omit<T, K>;

  for (const key of keys) {
    delete result[key];
  }
  return result as Omit<T, K>;
};

/**
 * Parses an HTTP `Range` header string (e.g., "bytes=0-1023") into start, end,
 * and total file size byte offsets for partial content/streaming responses.
 *
 * @param fileSize - Total size of the target file in bytes
 * @param rangeHeader - Raw HTTP Range header string (e.g. "bytes=200-1000" or "bytes=500-")
 * @returns A tuple containing `[startByte, endByte, totalFileSize]`
 *
 * @example
 * getByteRange(5000, "bytes=0-1023")
 * // Returns [0, 1023, 5000]
 *
 * @example
 * getByteRange(5000, "bytes=1000-")
 * // Returns [1000, 4999, 5000]
 */
export const getByteRange = (
  fileSize: number,
  rangeHeader: string,
): [startByte: number, endByte: number, totalSize: number] => {
  if (!rangeHeader || fileSize <= 0) {
    return [0, Math.max(0, fileSize - 1), fileSize];
  }

  const [startByte = 0, endByte = 0] = rangeHeader
    .replace(/^bytes=/, "")
    .split("-")
    .map((val, index) => {
      const parsed = parseInt(val, 10);
      return Number.isNaN(parsed) ? (index === 0 ? 0 : fileSize - 1) : parsed;
    });

  return [startByte, endByte, fileSize];
};
