/**
 * Strips `null`, `undefined` and empty-string values from an object.
 *
 * Pass `deep = true` to recurse into nested plain objects. Arrays are kept as
 * values (their elements are not compacted).
 *
 * @example compactObject({ a: 1, b: null, c: "" }) // { a: 1 }
 * @example compactObject({ a: { b: null, c: 2 } }, true) // { a: { c: 2 } }
 */
export declare const compactObject: <T extends Record<string, any>>(obj: T, deep?: boolean) => Partial<T>;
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
export declare const deepMerge: <T extends Record<string, any>>(target: T, source: Record<string, any>) => T;
