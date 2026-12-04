/**
 * Nested & safe property retrieval.
 */

/**
 * Safely extracts a deeply nested **own** property from an object using a dot
 * path or path array. Returns `fallback` when any segment is missing.
 *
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
    : path.split(".").filter((key) => key.length > 0);

  let current = obj;
  for (const key of keys) {
    if (
      current === null ||
      current === undefined ||
      (typeof current !== "object" && typeof current !== "function") ||
      !Object.prototype.hasOwnProperty.call(current, key)
    ) {
      return fallback;
    }
    current = current[key];
  }

  return current === undefined || current === null ? fallback : (current as T);
};

/**
 * Asserts that a value is non-null and defined before returning it, otherwise
 * throws an `Error` with the given message.
 *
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
 * Returns a deduplicated copy of an array, optionally keyed by a property or
 * accessor function.
 *
 * @example getUnique([1, 2, 2, 3]) // [1, 2, 3]
 * @example getUnique(users, "id") // unique users by id
 */
export const getUnique = <T>(
  array: T[],
  key?: keyof T | ((item: T) => any),
): T[] => {
  if (!Array.isArray(array)) return [];
  if (key === undefined) return Array.from(new Set(array));

  const seen = new Set<unknown>();
  const getKey =
    typeof key === "function" ? key : (item: T) => item[key as keyof T];

  return array.filter((item) => {
    const value = getKey(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
};

/**
 * Returns the first element, or `fallback` for non-arrays and empty arrays.
 *
 * @example getFirst([10, 20, 30]) // 10
 * @example getFirst([], "empty") // "empty"
 */
export const getFirst = <T>(array: T[], fallback: T | null = null): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  return array[0] ?? fallback;
};

/**
 * Returns the last element, or `fallback` for non-arrays and empty arrays.
 *
 * @example getLast([10, 20, 30]) // 30
 * @example getLast([], null) // null
 */
export const getLast = <T>(array: T[], fallback: T | null = null): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  return array[array.length - 1] ?? fallback;
};

/**
 * Returns a random element from an array using `Math.random`.
 *
 * @example getRandom([1, 2, 3, 4]) // 3
 */
export const getRandom = <T>(
  array: T[],
  fallback: T | null = null,
): T | null => {
  if (!Array.isArray(array) || array.length === 0) return fallback;
  const index = Math.floor(Math.random() * array.length);
  return array[index] ?? fallback;
};

/**
 * Picks specific own properties into a new object.
 *
 * @example getPick({ a: 1, b: 2, c: 3 }, ["a", "c"]) // { a: 1, c: 3 }
 */
export const getPick = <T extends Record<string, any>, K extends keyof T>(
  obj: T,
  keys: K[],
): Pick<T, K> => {
  const result = {} as Pick<T, K>;
  if (!obj || typeof obj !== "object") return result;

  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      result[key] = obj[key];
    }
  }
  return result;
};

/**
 * Omits specific own properties and returns a new object.
 *
 * @example getOmit({ a: 1, b: 2, c: 3 }, ["b"]) // { a: 1, c: 3 }
 */
export const getOmit = <T extends Record<string, any>, K extends keyof T>(
  obj: T,
  keys: K[],
): Omit<T, K> => {
  if (!obj || typeof obj !== "object") return {} as Omit<T, K>;

  const result = { ...obj };
  for (const key of keys) {
    delete result[key];
  }
  return result as Omit<T, K>;
};

/**
 * Parses a single HTTP `Range` header (e.g. `"bytes=0-1023"`) into an inclusive
 * `[start, end, total]` tuple.
 *
 * Handles:
 * - explicit ranges: `bytes=200-1000`
 * - open-ended ranges: `bytes=1000-` → to EOF
 * - suffix ranges: `bytes=-500` → last 500 bytes
 *
 * The returned range is always satisfiable for `fileSize > 0`: invalid,
 * multi-range or unsatisfiable headers fall back to the whole file. Consumers
 * that must answer `416` should validate the header before calling this helper.
 *
 * @example getByteRange(5000, "bytes=0-1023") // [0, 1023, 5000]
 * @example getByteRange(5000, "bytes=1000-") // [1000, 4999, 5000]
 * @example getByteRange(5000, "bytes=-500") // [4500, 4999, 5000]
 */
export const getByteRange = (
  fileSize: number,
  rangeHeader: string,
): [startByte: number, endByte: number, totalSize: number] => {
  const size = Number.isSafeInteger(fileSize) && fileSize > 0 ? fileSize : 0;
  const wholeFile: [number, number, number] = [
    0,
    Math.max(0, size - 1),
    size,
  ];

  if (!rangeHeader || size === 0) return wholeFile;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return wholeFile;

  const [, rawStart = "", rawEnd = ""] = match;
  if (!rawStart && !rawEnd) return wholeFile;

  let start: number;
  let end: number;

  if (!rawStart) {
    // Suffix range: the last N bytes.
    const suffixLength = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
      return wholeFile;
    }
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : size - 1;

    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start > end ||
      start >= size
    ) {
      return wholeFile;
    }

    end = Math.min(end, size - 1);
  }

  return [start, end, size];
};
