/**
 * Encodes raw bytes as a Base64 string without spreading the whole buffer into
 * `String.fromCharCode` (which overflows the call stack for large payloads).
 */
const bytesToBase64 = (bytes: Uint8Array): string => {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
};

/** Decodes a Base64 string into raw bytes. Throws on malformed input. */
const base64ToBytes = (value: string): Uint8Array => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

/**
 * Narrows `Uint8Array` views (including `subarray` results) to the
 * `BufferSource` expected by Web Crypto under TypeScript's generic typed-array
 * types.
 */
const asBufferSource = (bytes: Uint8Array): BufferSource =>
  bytes as unknown as BufferSource;

/**
 * Encodes a UTF-8 string to a cross-runtime Base64 string.
 * Uses `Uint8Array` + `TextEncoder` instead of Node's `Buffer` or `escape()`.
 *
 * @example toBase64("hello 👋") // "aGVsbG8g8J+Rkw=="
 */
export const toBase64 = (str: string): string => {
  if (!str) return "";
  return bytesToBase64(new TextEncoder().encode(str));
};

/**
 * Decodes a Base64 string back into a UTF-8 string.
 *
 * @example fromBase64("aGVsbG8g8J+Rkw==") // "hello 👋"
 */
export const fromBase64 = (base64Str: string): string => {
  if (!base64Str) return "";
  return new TextDecoder().decode(base64ToBytes(base64Str));
};

/** Number of PBKDF2 iterations used by {@link encrypt}. */
const PBKDF2_ITERATIONS = 210_000;
/** Salt length in bytes for the versioned ciphertext format. */
const SALT_BYTES = 16;
/** AES-GCM nonce length in bytes. */
const IV_BYTES = 12;
/** Marks the PBKDF2-based payload format introduced in `@xyrah/u` 0.0.2. */
const FORMAT_PREFIX = "v2:";

const deriveKey = async (
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage,
): Promise<CryptoKey> => {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: asBufferSource(salt), iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
};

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
export const encrypt = async (
  text: string,
  passphrase: string,
): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, "encrypt");

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: asBufferSource(iv) },
    key,
    new TextEncoder().encode(text),
  );

  const payload = new Uint8Array(salt.length + iv.length + encrypted.byteLength);
  payload.set(salt, 0);
  payload.set(iv, salt.length);
  payload.set(new Uint8Array(encrypted), salt.length + iv.length);

  return FORMAT_PREFIX + bytesToBase64(payload);
};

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
export const decrypt = async (
  encryptedBase64: string,
  passphrase: string,
): Promise<string | null> => {
  try {
    if (encryptedBase64.startsWith(FORMAT_PREFIX)) {
      const payload = base64ToBytes(encryptedBase64.slice(FORMAT_PREFIX.length));
      const salt = payload.subarray(0, SALT_BYTES);
      const iv = payload.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
      const data = payload.subarray(SALT_BYTES + IV_BYTES);

      if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES) return null;

      const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS, "decrypt");
      const decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: asBufferSource(iv) },
        key,
        asBufferSource(data),
      );
      return new TextDecoder().decode(decrypted);
    }

    // Legacy 0.0.1 format: SHA-256(passphrase) as the AES-GCM key.
    const combined = base64ToBytes(encryptedBase64);
    const iv = combined.subarray(0, IV_BYTES);
    const data = combined.subarray(IV_BYTES);

    const passphraseHash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(passphrase),
    );
    const key = await crypto.subtle.importKey(
      "raw",
      passphraseHash,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: asBufferSource(iv) },
      key,
      asBufferSource(data),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
};
