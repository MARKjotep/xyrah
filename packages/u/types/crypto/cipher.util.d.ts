/**
 * Encodes a UTF-8 string to a cross-runtime Base64 string.
 * Uses Uint8Array + TextEncoder instead of Node Buffer or escape().
 * @example toBase64("hello 👋") // "aGVsbG8g8J+Rkw=="
 */
export declare const toBase64: (str: string) => string;
/**
 * Decodes a Base64 string back into a UTF-8 string.
 * @example fromBase64("aGVsbG8g8J+Rkw==") // "hello 👋"
 */
export declare const fromBase64: (base64Str: string) => string;
/**
 * Encrypts a string payload using AES-GCM (Web Crypto API) with a custom passphrase.
 * Returns a Base64 payload containing both the initialization vector (IV) and ciphertext.
 * @example const encrypted = await encrypt("secret payload", "my-secret-key");
 */
export declare const encrypt: (text: string, passphrase: string) => Promise<string>;
/**
 * Decrypts an AES-GCM encrypted payload produced by `encrypt()`.
 * Returns the decrypted string or null if decryption fails / wrong passphrase.
 * @example const original = await decrypt(encrypted, "my-secret-key");
 */
export declare const decrypt: (encryptedBase64: string, passphrase: string) => Promise<string | null>;
