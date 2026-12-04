/**
 * Normalizes Fetch `Headers`, Node incoming header objects, or plain records
 * into a lowercase `Record<string, string>`.
 *
 * Array values (such as Node's `set-cookie`) are joined with `", "`.
 *
 * @example parseHeaders(response.headers)
 */
export declare const parseHeaders: (headers: Headers | Record<string, any> | null | undefined) => Record<string, string>;
/**
 * Checks whether a `Content-Type` value represents JSON.
 *
 * Accepts the standard `application/json`, vendor `+json` types
 * (`application/ld+json`) and `text/json`, with or without parameters.
 *
 * @example isJsonContentType("application/json; charset=utf-8") // true
 * @example isJsonContentType("application/ld+json") // true
 * @example isJsonContentType("text/plain") // false
 */
export declare const isJsonContentType: (contentType: string | Headers | null | undefined) => boolean;
