/**
 * Asynchronously generates a SHA-256 hex digest using standard Web Crypto API.
 * @example await toSha256("hello world")
 */
export const toSha256 = async (str: string): Promise<string> => {
  if (!str) return "";
  const msgBuffer = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
};

/**
 * Fast, non-cryptographic hash generator (32-bit integer returned as hex).
 * Ideal for quick lookup keys or component keys.
 * @example fastHash("user_12345") // "7f3e8a12"
 */
export const fastHash = (str: string): string => {
  let hash = 5381;
  let i = str.length;
  while (i) {
    hash = (hash * 33) ^ str.charCodeAt(--i);
  }
  return (hash >>> 0).toString(16);
};
