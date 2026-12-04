/**
 * Safe alias for `JSON.stringify`.
 *
 * Objects and arrays always return a string. Other values may return
 * `undefined` (for example `undefined`, functions and symbols), matching the
 * native behaviour.
 *
 * @example ngify({ a: 1 }) // '{"a":1}'
 */
export function ngify(value: object): string;
export function ngify(value: unknown): string | undefined;
export function ngify(value: unknown): string | undefined {
  return JSON.stringify(value);
}

/**
 * Safely parses a JSON string. Returns `null` instead of throwing when the
 * input is empty, not a string, or invalid JSON.
 *
 * @example sparse<{ id: number }>('{"id":1}') // { id: 1 }
 * @example sparse("nope") // null
 */
export const sparse = <T = any>(str: string): T | null => {
  if (!str || typeof str !== "string") return null;
  try {
    return JSON.parse(str) as T;
  } catch {
    return null;
  }
};
