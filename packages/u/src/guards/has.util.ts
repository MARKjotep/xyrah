/**
 * Property & Structural Assertions
 */

/**
 * Type-safe check to determine if an object contains an explicit key.
 * Serves as a TypeScript guard narrowing the object type.
 * @example hasKey({ a: 1 }, "a") // true
 */
export const hasKey = <T extends object, K extends PropertyKey>(
  obj: T,
  key: K,
): obj is T & Record<K, unknown> => {
  return (
    obj !== null &&
    typeof obj === "object" &&
    Object.prototype.hasOwnProperty.call(obj, key)
  );
};

/**
 * Safely checks if a nested path exists within an object structure without throwing type errors.
 * Accepts dot notation or path arrays.
 * @example hasPath(user, "address.city") // true
 * @example hasPath(user, ["settings", "theme"]) // false
 */
export const hasPath = (
  obj: any,
  path: string | (string | number)[],
): boolean => {
  if (obj === null || obj === undefined) return false;

  const keys = Array.isArray(path)
    ? path
    : path.split(".").filter((k) => k.length > 0);

  let current = obj;
  for (const key of keys) {
    if (
      current === null ||
      current === undefined ||
      !Object.prototype.hasOwnProperty.call(current, key)
    ) {
      return false;
    }
    current = current[key];
  }
  return true;
};

/**
 * Checks whether a value is non-empty.
 * Returns false for null, undefined, empty strings, empty arrays, empty Sets/Maps, or empty objects.
 * @example hasValue("") // false
 * @example hasValue([1]) // true
 */
export const hasValue = (val: any): boolean => {
  if (val === null || val === undefined) return false;
  if (typeof val === "string" || Array.isArray(val)) return val.length > 0;
  if (val instanceof Set || val instanceof Map) return val.size > 0;
  if (typeof val === "object") return Object.keys(val).length > 0;
  return true;
};

/**
 * Collection & Content Checks
 */

/**
 * Checks if an array, string, Map, or Set contains a target item.
 * Works uniformly across strings and iterable structures.
 * @example hasItem([1, 2, 3], 2) // true
 * @example hasItem("hello", "ell") // true
 */
export const hasItem = <T>(
  collection: Iterable<T> | string | null | undefined,
  target: any,
): boolean => {
  if (collection === null || collection === undefined) return false;
  if (typeof collection === "string")
    return collection.includes(String(target));
  if (Array.isArray(collection)) return collection.includes(target);
  if (collection instanceof Set || collection instanceof Map)
    return collection.has(target);

  for (const item of collection) {
    if (item === target) return true;
  }
  return false;
};

/**
 * Checks if an array contains all specified target elements.
 * @example hasAll([1, 2, 3], [1, 2]) // true
 */
export const hasAll = <T>(array: T[], targets: T[]): boolean => {
  if (!Array.isArray(array) || !Array.isArray(targets)) return false;
  const set = new Set(array);
  return targets.every((target) => set.has(target));
};

/**
 * Checks if an array contains at least one of the specified target elements.
 * @example hasAny([1, 2, 3], [3, 4, 5]) // true
 */
export const hasAny = <T>(array: T[], targets: T[]): boolean => {
  if (!Array.isArray(array) || !Array.isArray(targets)) return false;
  const set = new Set(array);
  return targets.some((target) => set.has(target));
};

/**
 * Checks whether an array contains duplicate elements.
 * @example hasDuplicates([1, 2, 2, 3]) // true
 */
export const hasDuplicates = <T>(array: T[]): boolean => {
  if (!Array.isArray(array)) return false;
  return new Set(array).size !== array.length;
};
