/**
 * Asynchronously generates a lowercase SHA-256 hex digest using the Web Crypto
 * API. Empty strings are hashed normally (the SHA-256 of `""`), which makes the
 * function suitable for integrity checks.
 *
 * @example await toSha256("hello world")
 */
export const toSha256 = async (str: string): Promise<string> => {
  const msgBuffer = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

/**
 * Fast, non-cryptographic 32-bit hash returned as a lowercase hex string
 * (djb2-xor variant). Use it for cache keys, not for security.
 *
 * @example fastHash("user_12345") // deterministic hex string
 */
export const fastHash = (str: string): string => {
  let hash = 5381;
  let i = str.length;
  while (i) {
    hash = (hash * 33) ^ str.charCodeAt(--i);
  }
  return (hash >>> 0).toString(16);
};
