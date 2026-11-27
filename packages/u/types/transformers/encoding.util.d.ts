/**
 * Encodes a string into a Uint8Array byte buffer using standard TextEncoder.
 */
export declare const buffed: (str: string) => Uint8Array;
/**
 * Encodes a string and returns its underlying ArrayBuffer.
 */
export declare const buffedArrayBuffer: (str: string) => ArrayBufferLike;
/**
 * Decodes a Base64 string into a UTF-8 string.
 */
export declare const buffer: (val: string) => string;
/**
 * Decodes a Uint8Array or BufferSource into a UTF-8 string.
 */
export declare const strDecode: (str: BufferSource) => string;
