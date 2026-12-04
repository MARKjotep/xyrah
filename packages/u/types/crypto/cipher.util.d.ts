/**
 * Encodes a UTF-8 string to a cross-runtime Base64 string.
 * Uses `Uint8Array` + `TextEncoder` instead of Node's `Buffer` or `escape()`.
 *
 * @example toBase64("hello 👋") // "aGVsbG8g8J+Rkw=="
 */
export declare const toBase64: (str: string) => string;
/**
 * Decodes a Base64 string back into a UTF-8 string.
 *
 * @example fromBase64("aGVsbG8g8J+Rkw==") // "hello 👋"
 */
export declare const fromBase64: (base64Str: string) => string;
/**
 * Encrypts a string payload using AES-256-GCM (Web Crypto API).
 *
 * The key is derived from the passphrase with PBKDF2-HMAC-SHA-256 and a random
 * 16-byte salt. The returned value is:
 *
 * ```text
 * "v2:" + base64(salt ‖ iv ‖ ciphertext)
 * ```
 *
 * Each call uses a fresh salt and IV. GCM authenticates the ciphertext, so
 * {@link decrypt} returns `null` when the passphrase is wrong or the payload
 * was modified.
 *
 * @example const encrypted = await encrypt("secret payload", "my-secret-key");
 */
export declare const encrypt: (text: string, passphrase: string) => Promise<string>;
/**
 * Decrypts a payload produced by {@link encrypt}.
 *
 * Supports both the current PBKDF2 format (`v2:` prefix) and the legacy
 * 0.0.1 format (plain base64 of `iv ‖ ciphertext`, key = SHA-256(passphrase))
 * so previously stored values keep working.
 *
 * @returns The decrypted string, or `null` when decryption fails.
 *
 * @example const original = await decrypt(encrypted, "my-secret-key");
 */
export declare const decrypt: (encryptedBase64: string, passphrase: string) => Promise<string | null>;
