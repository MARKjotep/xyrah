/**
 * Encodes a string into a Uint8Array byte buffer using standard TextEncoder.
 */
export const buffed = (str: string): Uint8Array => {
  return new TextEncoder().encode(str);
};

/**
 * Encodes a string and returns its underlying ArrayBuffer.
 */
export const buffedArrayBuffer = (str: string): ArrayBufferLike => {
  return new TextEncoder().encode(str).buffer;
};

/**
 * Decodes a Base64 string into a UTF-8 string.
 */
export const buffer = (val: string): string => {
  if (!val) return "";
  const binary = atob(val);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/**
 * Decodes a Uint8Array or BufferSource into a UTF-8 string.
 */
export const strDecode = (str: BufferSource): string => {
  if (!str) return "";
  return new TextDecoder().decode(str);
};
