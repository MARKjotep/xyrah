/**
 * Converts a string into a URL-friendly slug (e.g., "Hello World!" -> "hello-world").
 * Normalizes diacritics and removes invalid characters.
 */
export const toSlug = (str: string): string => {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, "") // Remove invalid chars
    .replace(/\s+/g, "-") // Collapse whitespace to hyphen
    .replace(/-+/g, "-"); // Collapse hyphens
};

/**
 * Converts camelCase, PascalCase, or space-separated strings into snake_case.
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
 * Converts snake_case, kebab-case, or space-separated strings into camelCase.
 * @example toCamelCase("first_name") // "firstName"
 */
export const toCamelCase = (str: string): string => {
  if (!str) return "";
  return str
    .toLowerCase()
    .replace(/[-_ ]+(.)?/g, (_, char) => (char ? char.toUpperCase() : ""));
};

/**
 * Collection & Structure Transformations
 */

/**
 * Converts an array of objects into a key-value object map based on a specified property.
 * @example toDictionary(users, "id") // { "1": { id: "1", name: "Alice" } }
 */
export const toDictionary = <T extends Record<string, any>, K extends keyof T>(
  array: T[],
  key: K,
): Record<string | number, T> => {
  return (array || []).reduce(
    (acc, item) => {
      const dictKey = item[key];
      if (dictKey !== undefined && dictKey !== null) {
        acc[String(dictKey)] = item;
      }
      return acc;
    },
    {} as Record<string | number, T>,
  );
};

/**
 * Groups an array of items into an object indexed by the string/number returned by the accessor function.
 * @example toGrouped(users, user => user.role) // { admin: [...], guest: [...] }
 */
export const toGrouped = <T>(
  array: T[],
  getKey: (item: T) => string | number,
): Record<string | number, T[]> => {
  return (array || []).reduce(
    (acc, item) => {
      const key = getKey(item);
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    },
    {} as Record<string | number, T[]>,
  );
};

/**
 * Converts a plain JavaScript object into a native ES6 Map instance.
 */
export const toMap = <K extends string | number | symbol, V>(
  obj: Record<K, V>,
): Map<K, V> => {
  return new Map(Object.entries(obj || {}) as [K, V][]);
};

/**
 * Value & Type Conversions
 */

/**
 * Converts a flat record object into a cross-runtime URLSearchParams object.
 * Arrays in values are appended as repetitive keys.
 * @example toSearchParams({ page: 1, tags: ["a", "b"] }).toString() // "page=1&tags=a&tags=b"
 */
export const toSearchParams = (
  params: Record<string, any>,
): URLSearchParams => {
  const searchParams = new URLSearchParams();
  if (!params || typeof params !== "object") return searchParams;

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      if (Array.isArray(value)) {
        value.forEach((v) => searchParams.append(key, String(v)));
      } else {
        searchParams.set(key, String(value));
      }
    }
  });

  return searchParams;
};
