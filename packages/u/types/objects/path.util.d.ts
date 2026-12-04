/**
 * Safely retrieves a deeply nested own property using a dot-notation path or a
 * path array. Inherited properties and prototype-mutating keys are ignored.
 *
 * @example getByPath({ user: { name: "Mark" } }, "user.name") // "Mark"
 * @example getByPath({ a: 1 }, "a.b") // undefined (never throws on primitives)
 */
export declare const getByPath: <T = unknown>(obj: Record<string, any> | null | undefined, path: string | (string | number)[], defaultValue?: T) => T | undefined;
/**
 * Sets a deeply nested property using a dot-notation path or a path array,
 * creating missing intermediate objects.
 *
 * Throws a `TypeError` when the path contains `__proto__`, `prototype` or
 * `constructor`, which prevents prototype pollution from untrusted input.
 *
 * @example setByPath(obj, "user.settings.theme", "dark")
 */
export declare const setByPath: (obj: Record<string, any>, path: string | (string | number)[], value: unknown) => void;
