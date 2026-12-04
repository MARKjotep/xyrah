/**
 * Generates an RFC 4122 version 4 UUID.
 *
 * Built on `crypto.getRandomValues` rather than `crypto.randomUUID`, because the
 * latter is only exposed in secure browser contexts. Works in Node 20+, Bun and
 * browsers.
 *
 * @example uuid() // "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 */
export const uuid = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));

  // Set version (4) and variant (RFC 4122) bits.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
};

/** Alphabet used by {@link generateToken}; 62 URL-safe characters. */
const TOKEN_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * Generates a cryptographically secure random alphanumeric string.
 *
 * Bytes are drawn until the output length is reached and values that would
 * introduce modulo bias are rejected, so every character is uniformly likely.
 *
 * @example generateToken(16) // "a8f2k0p9z3x7v1q4"
 */
export const generateToken = (length = 32): string => {
  const target = Math.max(0, Math.floor(length));
  if (target === 0) return "";

  // Largest multiple of the alphabet length that fits in a byte. Bytes at or
  // above this limit are rejected to keep the distribution uniform.
  const limit = 256 - (256 % TOKEN_CHARS.length);
  let result = "";

  while (result.length < target) {
    const bytes = crypto.getRandomValues(
      new Uint8Array(Math.max(16, target - result.length)),
    );
    for (const byte of bytes) {
      if (byte >= limit) continue;
      result += TOKEN_CHARS[byte % TOKEN_CHARS.length];
      if (result.length === target) break;
    }
  }

  return result;
};

/**
 * Masks sensitive strings, revealing only trailing characters.
 * Strings at or below `visibleEndChars` are returned unchanged.
 *
 * @example mask("1234567890123456", 4) // "••••••••••••3456"
 */
export const mask = (
  str: string,
  visibleEndChars = 4,
  maskChar = "•",
): string => {
  if (!str) return "";
  const visible = Math.max(0, Math.floor(visibleEndChars));
  if (str.length <= visible) return str;
  const maskedLength = str.length - visible;
  return maskChar.repeat(maskedLength) + str.slice(maskedLength);
};
