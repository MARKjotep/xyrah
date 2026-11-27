/**
 * Recursively or shallowly strips null, undefined, or empty string values from an object.
 * @example compactObject({ a: 1, b: null, c: "" }) // { a: 1 }
 */
export declare const compactObject: <T extends Record<string, any>>(obj: T) => Partial<T>;
/**
 * Performs a deep merge of two plain objects.
 * @example deepMerge({ a: { b: 1 } }, { a: { c: 2 } }) // { a: { b: 1, c: 2 } }
 */
export declare const deepMerge: <T extends Record<string, any>>(target: T, source: Record<string, any>) => T;
