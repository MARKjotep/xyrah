/**
 * Generates an RFC 4122 version 4 UUID.
 *
 * Built on `crypto.getRandomValues` rather than `crypto.randomUUID`, because the
 * latter is only exposed in secure browser contexts. Works in Node 20+, Bun and
 * browsers.
 *
 * @example uuid() // "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 */
export declare const uuid: () => string;
/**
 * Generates a cryptographically secure random alphanumeric string.
 *
 * Bytes are drawn until the output length is reached and values that would
 * introduce modulo bias are rejected, so every character is uniformly likely.
 *
 * @example generateToken(16) // "a8f2k0p9z3x7v1q4"
 */
export declare const generateToken: (length?: number) => string;
/**
 * Masks sensitive strings, revealing only trailing characters.
 * Strings at or below `visibleEndChars` are returned unchanged.
 *
 * @example mask("1234567890123456", 4) // "••••••••••••3456"
 */
export declare const mask: (str: string, visibleEndChars?: number, maskChar?: string) => string;
