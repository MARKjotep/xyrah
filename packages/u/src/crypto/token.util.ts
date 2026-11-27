/**
 * Generates an RFC 4122 compliant version 4 UUID using Web Crypto API.
 * @example uuid() // "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
 */
export const uuid = (): string => {
  return crypto.randomUUID();
};

/**
 * Generates a cryptographically secure random alphanumeric string.
 * @example generateToken(16) // "a8f2k0p9z3x7v1q4"
 */
export const generateToken = (length = 32): string => {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);

  let result = "";
  for (let i = 0; i < length; i++) {
    const val = array[i];
    if (val !== undefined) {
      result += chars[val % chars.length];
    }
  }
  return result;
};

/**
 * Masks sensitive strings, revealing only trailing characters.
 * @example mask("1234567890123456", 4) // "••••••••••••3456"
 */
export const mask = (
  str: string,
  visibleEndChars = 4,
  maskChar = "•",
): string => {
  if (!str) return "";
  if (str.length <= visibleEndChars) return str;
  const maskedLength = str.length - visibleEndChars;
  return maskChar.repeat(maskedLength) + str.slice(maskedLength);
};
