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
 * Truncates a string to a specified max length and appends an ellipsis.
 *
 * @example truncate("This is a long sentence", 10) // "This is a..."
 */
export declare const truncate: (str: string, maxLength: number, suffix?: string) => string;
/**
 * Formats a raw phone string into a standard international format.
 *
 * @example formatPhone("09171234567", "+63") // "+63 917 123 4567"
 */
export declare const formatPhone: (phone: string, countryCode?: string) => string;
