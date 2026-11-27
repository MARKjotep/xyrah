/**
 * Generates an RFC 4122 compliant version 4 UUID using Web Crypto API.
 * @example uuid() // "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 */
export declare const uuid: () => string;
/**
 * Generates a cryptographically secure random alphanumeric string.
 * @example generateToken(16) // "a8f2k0p9z3x7v1q4"
 */
export declare const generateToken: (length?: number) => string;
/**
 * Masks sensitive strings, revealing only trailing characters.
 * @example mask("1234567890123456", 4) // "••••••••••••3456"
 */
export declare const mask: (str: string, visibleEndChars?: number, maskChar?: string) => string;
