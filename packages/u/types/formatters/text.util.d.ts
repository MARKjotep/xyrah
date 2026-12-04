/**
 * Capitalizes the first letter of a string.
 *
 * @example capitalize("hello world") // "Hello world"
 */
export declare const capitalize: (str: string) => string;
/**
 * Capitalizes the first letter of every word in a string.
 *
 * @example toTitleCase("hello world again") // "Hello World Again"
 */
export declare const toTitleCase: (str: string) => string;
/**
 * Truncates a string to a maximum length and appends an ellipsis.
 *
 * When `maxLength` is not longer than the suffix, the result is the truncated
 * source (no suffix) so the output never exceeds `maxLength`.
 *
 * @example truncate("This is a long sentence", 13) // "This is a..."
 */
export declare const truncate: (str: string, maxLength: number, suffix?: string) => string;
/**
 * Formats a phone number into a readable international shape.
 *
 * Understands Philippine mobile numbers in local (`0917…`) and international
 * (`+63917…`, `63917…`) form. Other input is returned unchanged.
 *
 * @example formatPhone("09171234567", "+63") // "+63 917 123 4567"
 * @example formatPhone("+639171234567") // "+63 917 123 4567"
 */
export declare const formatPhone: (phone: string, countryCode?: string) => string;
