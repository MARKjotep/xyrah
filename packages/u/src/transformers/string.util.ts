/**
 * Replaces `{placeholder}` tokens in a template with values from an object.
 * Missing or nullish values render as an empty string.
 *
 * @example interpolate("Hello {name}!", { name: "Mark" }) // "Hello Mark!"
 */
export const interpolate = (
  template: string,
  vars: Record<string, any>,
): string => {
  if (!template) return "";
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key];
    return value !== undefined && value !== null ? String(value) : "";
  });
};

/**
 * Unescapes the five common HTML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`,
 * `&#39;`). The replacement is single-pass, so `&amp;lt;` stays `&lt;`.
 *
 * @example unescapeHtml("&lt;div&gt;Hello&lt;/div&gt;") // "<div>Hello</div>"
 */
export const unescapeHtml = (str: string): string => {
  if (!str) return "";
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
  };
  return str.replace(
    /&amp;|&lt;|&gt;|&quot;|&#39;/g,
    (tag) => entities[tag] ?? tag,
  );
};

const CHAR_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const CHAR_LOWER = "abcdefghijklmnopqrstuvwxyz";
const CHAR_ALPHA = CHAR_UPPER + CHAR_LOWER;

/**
 * Converts a kebab-case string to camelCase. A leading hyphen (vendor prefix)
 * is dropped without capitalizing: `-webkit-transform` → `webkitTransform`.
 *
 * @example camel("hello-world") // "helloWorld"
 * @example camel("-webkit-transform") // "webkitTransform"
 */
export const camel = (str: string): string => {
  if (!str) return "";
  const input = str.startsWith("-") ? str.slice(1) : str;
  return input.replace(/-+([a-zA-Z0-9])/g, (_, char: string) =>
    char.toUpperCase(),
  );
};

/**
 * Converts a camelCase string back to kebab-case, adding a leading hyphen for
 * the common vendor prefixes (`webkit`, `moz`, `ms`, `o`).
 *
 * @example reCamel("helloWorld") // "hello-world"
 * @example reCamel("webkitTransform") // "-webkit-transform"
 */
export const reCamel = (input: string): string => {
  if (!input) return "";
  const prefixed = /^(webkit|moz|ms|o)(?=[A-Z])/.test(input)
    ? `-${input}`
    : input;
  return prefixed.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
};

/**
 * Strips all occurrences of a target string from both ends.
 *
 * @example strip("/hello/world/", "/") // "hello/world"
 */
export const strip = (str: string, charToStrip: string): string => {
  if (!str || !charToStrip) return str;
  const escaped = charToStrip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return str.replace(new RegExp(`^(?:${escaped})+|(?:${escaped})+$`, "g"), "");
};

/**
 * Strips a single occurrence of a target string from the start or end.
 *
 * @example stripOnce("/hello/", "/") // "hello/"
 */
export const stripOnce = (char: string, tostrip: string): string => {
  if (!char || !tostrip) return char;
  const escaped = tostrip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return char.replace(new RegExp(`^${escaped}|${escaped}$`, "g"), "");
};

/**
 * Returns a random ASCII letter. Uses `Math.random`; use `generateToken` when
 * the value must be unpredictable.
 */
export const randomAZ = (): string => {
  const index = Math.floor(Math.random() * CHAR_ALPHA.length);
  return CHAR_ALPHA[index]!;
};

/**
 * Generates a random alphanumeric ID whose first character is a letter.
 *
 * Uses `Math.random` and is **not** suitable for security-sensitive tokens.
 *
 * @example makeID(8) // "aB79x21M"
 */
export const makeID = (length: number): string => {
  const target = Math.max(0, Math.floor(length));
  const nums = "0123456789";
  const pool = CHAR_ALPHA + nums;
  let result = "";

  for (let i = 0; i < target; i++) {
    const currentPool = i === 0 ? CHAR_ALPHA : pool;
    result += currentPool.charAt(
      Math.floor(Math.random() * currentPool.length),
    );
  }

  return result;
};
