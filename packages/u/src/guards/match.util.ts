/**
 * Type guard that checks whether a value matches one of the provided allowed options.
 * Narrows the TypeScript type to the union of allowed values.
 * @example
 * const role = "admin";
 * if (isOneOf(role, ["admin", "editor"] as const)) { ... }
 */
export const isOneOf = <T>(val: unknown, options: readonly T[]): val is T => {
  return options.includes(val as T);
};

/**
 * Checks if two values are shallowly equal (arrays, objects, or primitive values).
 * @example isShallowEqual({ a: 1 }, { a: 1 }) // true
 */
export const isShallowEqual = (a: any, b: any): boolean => {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  )
    return false;

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);

  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) {
      return false;
    }
  }

  return true;
};
