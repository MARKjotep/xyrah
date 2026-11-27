/**
 * Recursively or shallowly strips null, undefined, or empty string values from an object.
 * @example compactObject({ a: 1, b: null, c: "" }) // { a: 1 }
 */
export const compactObject = <T extends Record<string, any>>(
  obj: T,
): Partial<T> => {
  if (!obj || typeof obj !== "object") return {};
  const result: Record<string, any> = {};

  Object.entries(obj).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") {
      result[key] = value;
    }
  });

  return result as Partial<T>;
};

/**
 * Performs a deep merge of two plain objects.
 * @example deepMerge({ a: { b: 1 } }, { a: { c: 2 } }) // { a: { b: 1, c: 2 } }
 */
export const deepMerge = <T extends Record<string, any>>(
  target: T,
  source: Record<string, any>,
): T => {
  const output = { ...target } as Record<string, any>;

  if (
    target &&
    typeof target === "object" &&
    source &&
    typeof source === "object"
  ) {
    Object.keys(source).forEach((key) => {
      const srcVal = source[key];
      const tgtVal = output[key];

      if (
        srcVal &&
        typeof srcVal === "object" &&
        !Array.isArray(srcVal) &&
        tgtVal &&
        typeof tgtVal === "object" &&
        !Array.isArray(tgtVal)
      ) {
        output[key] = deepMerge(tgtVal, srcVal);
      } else {
        output[key] = srcVal;
      }
    });
  }

  return output as T;
};
