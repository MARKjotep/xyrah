/**
 * Normalizes Fetch API Headers, Node/Express incoming headers objects, or raw string headers into a plain Record object.
 *
 * @example parseHeaders(response.headers)
 */
export declare const parseHeaders: (headers: Headers | Record<string, any> | null | undefined) => Record<string, string>;
/**
 * Checks if a content-type header string or Headers instance represents JSON data.
 *
 * @example isJsonContentType("application/json; charset=utf-8") // true
 */
export declare const isJsonContentType: (contentType: string | Headers | null | undefined) => boolean;
