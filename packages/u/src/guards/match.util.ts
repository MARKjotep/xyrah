/**
 * Type guard that checks whether a value matches one of the provided allowed
 * options. Narrows the TypeScript type to the union of allowed values.
 *
 * @example
 * const role = "admin";
 * if (isOneOf(role, ["admin", "editor"] as const)) { ... }
 */
export const isOneOf = <T>(val: unknown, options: readonly T[]): val is T => {
  return options.includes(val as T);
};

/**
 * Shallow equality for primitives, arrays, plain objects and the common
 * built-ins (`Date`, `RegExp`, `Map`, `Set`).
 *
 * Nested objects are compared by reference. Values with different prototypes
 * are never equal.
 *
 * @example isShallowEqual({ a: 1 }, { a: 1 }) // true
 * @example isShallowEqual([1, 2], [1, 2]) // true
 */
export const isShallowEqual = (a: any, b: any): boolean => {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  ) {
    return false;
  }

  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;

  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }

  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }

  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [key, value] of a) {
      if (!b.has(key) || !Object.is(b.get(key), value)) return false;
    }
    return true;
  }

  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const value of a) {
      if (!b.has(value)) return false;
    }
    return true;
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !Object.is(a[key], b[key])
    ) {
      return false;
    }
  }

  return true;
};
