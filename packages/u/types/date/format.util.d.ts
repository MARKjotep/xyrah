/**
 * Formats a date using custom token patterns or falls back to system locale formatting.
 * @example formatDate(new Date(), "YYYY-MM-DD HH:mm:ss") // "2026-08-22 16:51:00"
 */
export declare const formatDate: (date: number | string | Date, pattern?: string, locale?: string | string[]) => string;
/**
 * Returns a human-readable relative time string ("2 hours ago", "just now").
 * @example timeAgo(new Date(Date.now() - 3600000)) // "1 hour ago"
 */
export declare const timeAgo: (date: Date | string | number, locale?: string) => string;
/**
 * Returns an ISO date string formatted as 'YYYY-MM-DD'.
 * @example toIsoDateString(new Date()) // "2026-08-22"
 */
export declare const toIsoDateString: (date: Date | string | number) => string;
