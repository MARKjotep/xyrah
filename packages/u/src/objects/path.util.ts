/**
 * Safely retrieves a deeply nested property value from an object using a dot-notation path.
 *
 * @example getByPath({ user: { name: "Mark" } }, "user.name") // "Mark"
 */
export const getByPath = <T = any>(
  obj: Record<string, any> | null | undefined,
  path: string,
  defaultValue?: T,
): T | undefined => {
  if (!obj || typeof obj !== "object" || !path) return defaultValue;

  const keys = path.split(".");
  let current: any = obj;

  for (const key of keys) {
    if (current === null || current === undefined || !(key in current)) {
      return defaultValue;
    }
    current = current[key];
  }

  return current as T;
};

/**
 * Sets a deeply nested property value on an object using a dot-notation path.
 * Creates missing nested objects automatically.
 *
 * @example setByPath(obj, "user.settings.theme", "dark")
 */
export const setByPath = (
  obj: Record<string, any>,
  path: string,
  value: any,
): void => {
  if (!obj || typeof obj !== "object" || !path) return;

  const keys = path.split(".");
  let current = obj;

  keys.forEach((key, index) => {
    if (index === keys.length - 1) {
      current[key] = value;
    } else {
      if (!current[key] || typeof current[key] !== "object") {
        current[key] = {};
      }
      current = current[key];
    }
  });
};
