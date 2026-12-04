/**
 * Encodes a string into a `Uint8Array` using the standard `TextEncoder`.
 *
 * @example buffed("hi") // Uint8Array [104, 105]
 */
export declare const buffed: (str: string) => Uint8Array;
/**
 * Encodes a string and returns its underlying `ArrayBuffer`.
 */
export declare const buffedArrayBuffer: (str: string) => ArrayBuffer;
/**
 * Decodes a Base64 string into a UTF-8 string.
 *
 * Named `buffer` for historical reasons; it is unrelated to Node's `Buffer`.
 *
 * @example buffer("aGVsbG8=") // "hello"
 */
export declare const buffer: (val: string) => string;
/**
 * Decodes a `Uint8Array` or other `BufferSource` into a UTF-8 string.
 *
 * @example strDecode(new TextEncoder().encode("hi")) // "hi"
 */
export declare const strDecode: (str: BufferSource) => string;
