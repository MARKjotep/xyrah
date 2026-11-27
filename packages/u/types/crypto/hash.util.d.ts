/**
 * Asynchronously generates a SHA-256 hex digest using standard Web Crypto API.
 * @example await toSha256("hello world")
 */
export declare const toSha256: (str: string) => Promise<string>;
/**
 * Fast, non-cryptographic hash generator (32-bit integer returned as hex).
 * Ideal for quick lookup keys or component keys.
 * @example fastHash("user_12345") // "7f3e8a12"
 */
export declare const fastHash: (str: string) => string;
