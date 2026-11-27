/**
 * Encodes a UTF-8 string to a cross-runtime Base64 string.
 * Uses Uint8Array + TextEncoder instead of Node Buffer or escape().
 * @example toBase64("hello 👋") // "aGVsbG8g8J+Rkw=="
 */
export const toBase64 = (str: string): string => {
  if (!str) return "";
  const bytes = new TextEncoder().encode(str);
  let binString = "";
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte !== undefined) {
      binString += String.fromCharCode(byte);
    }
  }
  return btoa(binString);
};

/**
 * Decodes a Base64 string back into a UTF-8 string.
 * @example fromBase64("aGVsbG8g8J+Rkw==") // "hello 👋"
 */
export const fromBase64 = (base64Str: string): string => {
  if (!base64Str) return "";
  const binString = atob(base64Str);
  const bytes = Uint8Array.from(binString, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/**
 * Encrypts a string payload using AES-GCM (Web Crypto API) with a custom passphrase.
 * Returns a Base64 payload containing both the initialization vector (IV) and ciphertext.
 * @example const encrypted = await encrypt("secret payload", "my-secret-key");
 */
export const encrypt = async (
  text: string,
  passphrase: string,
): Promise<string> => {
  const enc = new TextEncoder();
  const pwHash = await crypto.subtle.digest("SHA-256", enc.encode(passphrase));
  const key = await crypto.subtle.importKey(
    "raw",
    pwHash,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(text),
  );

  const combined = new Uint8Array(iv.length + encryptedBuffer.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encryptedBuffer), iv.length);

  let binString = "";
  for (let i = 0; i < combined.length; i++) {
    const byte = combined[i];
    if (byte !== undefined) {
      binString += String.fromCharCode(byte);
    }
  }

  return btoa(binString);
};

/**
 * Decrypts an AES-GCM encrypted payload produced by `encrypt()`.
 * Returns the decrypted string or null if decryption fails / wrong passphrase.
 * @example const original = await decrypt(encrypted, "my-secret-key");
 */
export const decrypt = async (
  encryptedBase64: string,
  passphrase: string,
): Promise<string | null> => {
  try {
    const binString = atob(encryptedBase64);
    const combined = Uint8Array.from(binString, (char) => char.charCodeAt(0));

    const iv = combined.slice(0, 12);
    const data = combined.slice(12);

    const enc = new TextEncoder();
    const pwHash = await crypto.subtle.digest(
      "SHA-256",
      enc.encode(passphrase),
    );
    const key = await crypto.subtle.importKey(
      "raw",
      pwHash,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );

    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      data,
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    return null;
  }
};
