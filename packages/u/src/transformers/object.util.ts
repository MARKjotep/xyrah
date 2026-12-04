import { isPlainObject } from "../guards/is.util";

/**
 * Strips `null`, `undefined` and empty-string values from an object.
 *
 * Pass `deep = true` to recurse into nested plain objects. Arrays are kept as
 * values (their elements are not compacted).
 *
 * @example compactObject({ a: 1, b: null, c: "" }) // { a: 1 }
 * @example compactObject({ a: { b: null, c: 2 } }, true) // { a: { c: 2 } }
 */
export const compactObject = <T extends Record<string, any>>(
  obj: T,
  deep = false,
): Partial<T> => {
  if (!obj || typeof obj !== "object") return {};
  const result: Record<string, any> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined || value === "") continue;

    result[key] = deep && isPlainObject(value) ? compactObject(value, true) : value;
  }

  return result as Partial<T>;
};

/** Keys that must never be assigned while merging. */
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * Recursively merges two plain objects into a new object. Nested plain objects
 * are merged; arrays are copied (source arrays replace target arrays); other
 * values are assigned. The inputs are not mutated.
 *
 * `__proto__`, `prototype` and `constructor` keys are skipped to avoid
 * prototype pollution from untrusted data.
 *
 * @example deepMerge({ a: { b: 1 } }, { a: { c: 2 } }) // { a: { b: 1, c: 2 } }
 */
export const deepMerge = <T extends Record<string, any>>(
  target: T,
  source: Record<string, any>,
): T => {
  if (!target || typeof target !== "object") {
    return (source && typeof source === "object" ? { ...source } : {}) as T;
  }

  const output: Record<string, any> = { ...target };
  if (!source || typeof source !== "object") return output as T;

  for (const [key, sourceValue] of Object.entries(source)) {
    if (UNSAFE_KEYS.has(key)) continue;

    const targetValue = output[key];

    if (isPlainObject(sourceValue) && isPlainObject(targetValue)) {
      output[key] = deepMerge(targetValue, sourceValue);
    } else if (Array.isArray(sourceValue)) {
      output[key] = [...sourceValue];
    } else {
      output[key] = sourceValue;
    }
  }

  return output as T;
};
