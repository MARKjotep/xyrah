/**
 * Asynchronously generates a lowercase SHA-256 hex digest using the Web Crypto
 * API. Empty strings are hashed normally (the SHA-256 of `""`), which makes the
 * function suitable for integrity checks.
 *
 * @example await toSha256("hello world")
 */
export declare const toSha256: (str: string) => Promise<string>;
/**
 * Fast, non-cryptographic 32-bit hash returned as a lowercase hex string
 * (djb2-xor variant). Use it for cache keys, not for security.
 *
 * @example fastHash("user_12345") // deterministic hex string
 */
export declare const fastHash: (str: string) => string;
