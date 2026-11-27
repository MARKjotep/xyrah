/**
 * Checks if a string is a valid email address.
 * @example isEmail("test@example.com") // true
 */
export declare const isEmail: (val: unknown) => val is string;
/**
 * Checks if a string is a valid HTTP or HTTPS URL.
 * Uses native URL constructor for cross-runtime accuracy.
 * @example isUrl("https://example.com") // true
 */
export declare const isUrl: (val: unknown) => val is string;
/**
 * Checks if a string matches standard RFC 4122 UUID format (v1-v5).
 * @example isUuid("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d") // true
 */
export declare const isUuid: (val: unknown) => val is string;
/**
 * Checks if a string contains valid JSON without throwing.
 * @example isJson('{"a":1}') // true
 */
export declare const isJson: (val: unknown) => val is string;
