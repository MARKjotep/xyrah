/**
 * Replaces placeholders in a string template with matching object properties.
 * @example interpolate("Hello {name}!", { name: "Mark" }) // "Hello Mark!"
 */
export declare const interpolate: (template: string, vars: Record<string, any>) => string;
/**
 * Unescapes standard HTML entity codes back into text.
 * @example unescapeHtml("&lt;div&gt;Hello&lt;/div&gt;") // "<div>Hello</div>"
 */
export declare const unescapeHtml: (str: string) => string;
/**
 * Converts a kebab-case string to camelCase.
 * @example camel("hello-world") // "helloWorld"
 */
export declare const camel: (str: string) => string;
/**
 * Converts a camelCase string back to kebab-case (with vendor prefix handling).
 * @example reCamel("helloWorld") // "hello-world"
 * @example reCamel("webkitTransform") // "-webkit-transform"
 */
export declare const reCamel: (_case: string) => string;
/**
 * Strips occurrences of a target character from both ends of a string.
 * @example strip("/hello/world/", "/") // "hello/world"
 */
export declare const strip: (str: string, charToStrip: string) => string;
/**
 * Strips a single occurrence of a target character from the start or end of a string.
 * @example stripOnce("/hello/", "/") // "hello/"
 */
export declare const stripOnce: (char: string, tostrip: string) => string;
/**
 * Returns a single random uppercase or lowercase letter (A-Z, a-z).
 */
export declare const randomAZ: () => string;
/**
 * Generates an alphanumeric random ID string of specified length.
 * @example makeID(8) // "aB79x21M"
 */
export declare const makeID: (length: number) => string;
