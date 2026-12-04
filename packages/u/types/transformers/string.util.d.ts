/**
 * Replaces `{placeholder}` tokens in a template with values from an object.
 * Missing or nullish values render as an empty string.
 *
 * @example interpolate("Hello {name}!", { name: "Mark" }) // "Hello Mark!"
 */
export declare const interpolate: (template: string, vars: Record<string, any>) => string;
/**
 * Unescapes the five common HTML entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`,
 * `&#39;`). The replacement is single-pass, so `&amp;lt;` stays `&lt;`.
 *
 * @example unescapeHtml("&lt;div&gt;Hello&lt;/div&gt;") // "<div>Hello</div>"
 */
export declare const unescapeHtml: (str: string) => string;
/**
 * Converts a kebab-case string to camelCase. A leading hyphen (vendor prefix)
 * is dropped without capitalizing: `-webkit-transform` → `webkitTransform`.
 *
 * @example camel("hello-world") // "helloWorld"
 * @example camel("-webkit-transform") // "webkitTransform"
 */
export declare const camel: (str: string) => string;
/**
 * Converts a camelCase string back to kebab-case, adding a leading hyphen for
 * the common vendor prefixes (`webkit`, `moz`, `ms`, `o`).
 *
 * @example reCamel("helloWorld") // "hello-world"
 * @example reCamel("webkitTransform") // "-webkit-transform"
 */
export declare const reCamel: (input: string) => string;
/**
 * Strips all occurrences of a target string from both ends.
 *
 * @example strip("/hello/world/", "/") // "hello/world"
 */
export declare const strip: (str: string, charToStrip: string) => string;
/**
 * Strips a single occurrence of a target string from the start or end.
 *
 * @example stripOnce("/hello/", "/") // "hello/"
 */
export declare const stripOnce: (char: string, tostrip: string) => string;
/**
 * Returns a random ASCII letter. Uses `Math.random`; use `generateToken` when
 * the value must be unpredictable.
 */
export declare const randomAZ: () => string;
/**
 * Generates a random alphanumeric ID whose first character is a letter.
 *
 * Uses `Math.random` and is **not** suitable for security-sensitive tokens.
 *
 * @example makeID(8) // "aB79x21M"
 */
export declare const makeID: (length: number) => string;
