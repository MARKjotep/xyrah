/**
 * Formats a date using custom token patterns.
 *
 * Returns an empty string for invalid dates.
 *
 * @param date - Date instance, ISO string or timestamp
 * @param pattern - Token pattern (default: `"YYYY-MM-DD HH:mm:ss"`)
 * @param locale - Optional locale or list of locales for names and AM/PM
 *
 * @example formatDate(new Date(), "YYYY-MM-DD HH:mm:ss") // "2026-08-22 16:51:00"
 */
export declare const formatDate: (date: number | string | Date, pattern?: string, locale?: string | string[]) => string;
/**
 * Returns a human-readable relative time string ("2 hours ago", "in 1 day").
 *
 * @param date - Target date, ISO string or timestamp
 * @param locale - BCP 47 locale used by `Intl.RelativeTimeFormat` (default: `"en-US"`)
 *
 * @example timeAgo(new Date(Date.now() - 3_600_000)) // "1 hour ago"
 */
export declare const timeAgo: (date: Date | string | number, locale?: string) => string;
/**
 * Returns the UTC calendar date as `YYYY-MM-DD`.
 *
 * Uses UTC like `Date#toISOString()`, so callers in other time zones should
 * format explicitly when local time is required.
 *
 * @example toIsoDateString(new Date()) // "2026-08-22"
 */
export declare const toIsoDateString: (date: Date | string | number) => string;
