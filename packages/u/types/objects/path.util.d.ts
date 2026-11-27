/**
 * Safely retrieves a deeply nested property value from an object using a dot-notation path.
 *
 * @example getByPath({ user: { name: "Mark" } }, "user.name") // "Mark"
 */
export declare const getByPath: <T = any>(obj: Record<string, any> | null | undefined, path: string, defaultValue?: T) => T | undefined;
/**
 * Sets a deeply nested property value on an object using a dot-notation path.
 * Creates missing nested objects automatically.
 *
 * @example setByPath(obj, "user.settings.theme", "dark")
 */
export declare const setByPath: (obj: Record<string, any>, path: string, value: any) => void;
