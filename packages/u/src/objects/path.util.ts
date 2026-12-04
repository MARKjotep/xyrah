/** Keys that could mutate an object's prototype chain when traversed. */
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/** Splits a dot path or returns a path array unchanged. */
const toPath = (path: string | (string | number)[]): (string | number)[] =>
  Array.isArray(path)
    ? path
    : path.split(".").filter((key) => key.length > 0);

/**
 * Safely retrieves a deeply nested own property using a dot-notation path or a
 * path array. Inherited properties and prototype-mutating keys are ignored.
 *
 * @example getByPath({ user: { name: "Mark" } }, "user.name") // "Mark"
 * @example getByPath({ a: 1 }, "a.b") // undefined (never throws on primitives)
 */
export const getByPath = <T = unknown>(
  obj: Record<string, any> | null | undefined,
  path: string | (string | number)[],
  defaultValue?: T,
): T | undefined => {
  if (!obj || typeof obj !== "object") return defaultValue;

  const keys = toPath(path);
  let current: unknown = obj;

  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(String(key))) return defaultValue;
    if (
      current === null ||
      (typeof current !== "object" && typeof current !== "function") ||
      !Object.prototype.hasOwnProperty.call(current, key)
    ) {
      return defaultValue;
    }
    current = (current as Record<string | number, unknown>)[key];
  }

  return current as T;
};

/**
 * Sets a deeply nested property using a dot-notation path or a path array,
 * creating missing intermediate objects.
 *
 * Throws a `TypeError` when the path contains `__proto__`, `prototype` or
 * `constructor`, which prevents prototype pollution from untrusted input.
 *
 * @example setByPath(obj, "user.settings.theme", "dark")
 */
export const setByPath = (
  obj: Record<string, any>,
  path: string | (string | number)[],
  value: unknown,
): void => {
  if (!obj || typeof obj !== "object") return;

  const keys = toPath(path);
  if (keys.length === 0) return;

  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(String(key))) {
      throw new TypeError(`Refusing to traverse unsafe object key "${String(key)}"`);
    }
  }

  let current: Record<string | number, any> = obj;

  keys.forEach((key, index) => {
    if (index === keys.length - 1) {
      current[key] = value;
      return;
    }

    const next = current[key];
    if (
      next === null ||
      (typeof next !== "object" && typeof next !== "function")
    ) {
      current[key] = {};
    }
    current = current[key];
  });
};
