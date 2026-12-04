/**
 * Encodes a string into a `Uint8Array` using the standard `TextEncoder`.
 *
 * @example buffed("hi") // Uint8Array [104, 105]
 */
export const buffed = (str: string): Uint8Array => {
  return new TextEncoder().encode(str);
};

/**
 * Encodes a string and returns its underlying `ArrayBuffer`.
 */
export const buffedArrayBuffer = (str: string): ArrayBuffer => {
  const bytes = new TextEncoder().encode(str);
  return bytes.buffer as ArrayBuffer;
};

/**
 * Decodes a Base64 string into a UTF-8 string.
 *
 * Named `buffer` for historical reasons; it is unrelated to Node's `Buffer`.
 *
 * @example buffer("aGVsbG8=") // "hello"
 */
export const buffer = (val: string): string => {
  if (!val) return "";
  const binary = atob(val);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/**
 * Decodes a `Uint8Array` or other `BufferSource` into a UTF-8 string.
 *
 * @example strDecode(new TextEncoder().encode("hi")) // "hi"
 */
export const strDecode = (str: BufferSource): string => {
  if (!str) return "";
  return new TextDecoder().decode(str);
};
