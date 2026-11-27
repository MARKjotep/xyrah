/**
 * Replaces placeholders in a string template with matching object properties.
 * @example interpolate("Hello {name}!", { name: "Mark" }) // "Hello Mark!"
 */
export const interpolate = (
  template: string,
  vars: Record<string, any>,
): string => {
  if (!template) return "";
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    return vars[key] !== undefined && vars[key] !== null
      ? String(vars[key])
      : "";
  });
};

/**
 * Unescapes standard HTML entity codes back into text.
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
 * Converts a kebab-case string to camelCase.
 * @example camel("hello-world") // "helloWorld"
 */
export const camel = (str: string): string => {
  if (!str) return "";
  return str.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
};

/**
 * Converts a camelCase string back to kebab-case (with vendor prefix handling).
 * @example reCamel("helloWorld") // "hello-world"
 * @example reCamel("webkitTransform") // "-webkit-transform"
 */
export const reCamel = (_case: string): string => {
  if (!_case) return "";
  let result = _case;
  if (result.startsWith("webkit")) {
    result = "-" + result;
  }
  return result.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
};

/**
 * Strips occurrences of a target character from both ends of a string.
 * @example strip("/hello/world/", "/") // "hello/world"
 */
export const strip = (str: string, charToStrip: string): string => {
  if (!str || !charToStrip) return str;
  // Escape special regex characters safely
  const escapedChar = charToStrip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return str.replace(new RegExp(`^${escapedChar}+|${escapedChar}+$`, "g"), "");
};

/**
 * Strips a single occurrence of a target character from the start or end of a string.
 * @example stripOnce("/hello/", "/") // "hello/"
 */
export const stripOnce = (char: string, tostrip: string): string => {
  if (!char || !tostrip) return char;
  const escapedChar = tostrip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return char.replace(new RegExp(`^${escapedChar}|${escapedChar}$`, "g"), "");
};

/**
 * Returns a single random uppercase or lowercase letter (A-Z, a-z).
 */
export const randomAZ = (): string => {
  const index = Math.floor(Math.random() * CHAR_ALPHA.length);
  return CHAR_ALPHA[index]!;
};

/**
 * Generates an alphanumeric random ID string of specified length.
 * @example makeID(8) // "aB79x21M"
 */
export const makeID = (length: number): string => {
  const nums = "0123456789";
  const charPool = CHAR_ALPHA + nums;
  let result = "";

  for (let i = 0; i < length; i++) {
    // Ensure the first character is an alphabetic character if intended
    const currentPool = i === 0 ? CHAR_ALPHA : charPool;
    result += currentPool.charAt(
      Math.floor(Math.random() * currentPool.length),
    );
  }

  return result;
};
