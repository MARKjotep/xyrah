/** Assigns an own enumerable property even for keys like `__proto__`. */
const setOwn = (
  target: Record<string | number, unknown>,
  key: string,
  value: unknown,
): void => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
};

/**
 * Converts a string into a URL-friendly slug (`"Hello World!"` →
 * `"hello-world"`). Diacritics are normalized and invalid characters removed.
 */
export const toSlug = (str: string): string => {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove combining accents.
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, "") // Remove invalid characters.
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, ""); // Trim leading/trailing hyphens.
};

/**
 * Converts camelCase, PascalCase, kebab-case or space-separated strings into
 * `snake_case`.
 *
 * @example toSnakeCase("firstName") // "first_name"
 */
export const toSnakeCase = (str: string): string => {
  if (!str) return "";
  return str
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
};

/**
 * Converts snake_case, kebab-case or space-separated strings into camelCase.
 * The whole input is lowercased first, so existing capitals are not preserved.
 *
 * @example toCamelCase("first_name") // "firstName"
 */
export const toCamelCase = (str: string): string => {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/[-_ ]+(.)?/g, (_, char: string | undefined) =>
      char ? char.toUpperCase() : "",
    );
};

/**
 * Converts an array of objects into an object keyed by one of their properties.
 * Later items win on duplicate keys. Unsafe keys such as `__proto__` are stored
 * as ordinary own properties.
 *
 * @example toDictionary(users, "id") // { "1": { id: "1", name: "Alice" } }
 */
export const toDictionary = <T extends Record<string, any>, K extends keyof T>(
  array: T[],
  key: K,
): Record<string, T> => {
  const result: Record<string, T> = {};
  if (!Array.isArray(array)) return result;

  for (const item of array) {
    const dictKey = item[key];
    if (dictKey !== undefined && dictKey !== null) {
      setOwn(result, String(dictKey), item);
    }
  }
  return result;
};

/**
 * Groups an array by the string or number returned by `getKey`.
 *
 * @example toGrouped(users, (user) => user.role) // { admin: [...], guest: [...] }
 */
export const toGrouped = <T>(
  array: T[],
  getKey: (item: T) => string | number,
): Record<string, T[]> => {
  const result: Record<string, T[]> = {};
  if (!Array.isArray(array)) return result;

  for (const item of array) {
    const key = String(getKey(item));
    const bucket = Object.prototype.hasOwnProperty.call(result, key)
      ? result[key]!
      : [];
    bucket.push(item);
    setOwn(result, key, bucket);
  }
  return result;
};

/**
 * Converts a plain object into a native `Map`.
 */
export const toMap = <K extends string | number | symbol, V>(
  obj: Record<K, V>,
): Map<K, V> => {
  return new Map(Object.entries(obj || {}) as [K, V][]);
};

/**
 * Converts a flat record into `URLSearchParams`. Array values become repeated
 * keys; `null` and `undefined` values are omitted.
 *
 * @example toSearchParams({ page: 1, tags: ["a", "b"] }).toString()
 * // "page=1&tags=a&tags=b"
 */
export const toSearchParams = (
  params: Record<string, any>,
): URLSearchParams => {
  const searchParams = new URLSearchParams();
  if (!params || typeof params !== "object") return searchParams;

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          searchParams.append(key, String(item));
        }
      }
    } else {
      searchParams.set(key, String(value));
    }
  }

  return searchParams;
};
