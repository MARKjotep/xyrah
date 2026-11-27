/**
 * Formats a numeric value into a localized currency string using native Intl.NumberFormat.
 *
 * @param amount - Number or string to convert
 * @param currency - ISO 4217 currency code (default: "PHP")
 * @param locale - BCP 47 language tag (default: "en-PH")
 * @returns Formatted currency string
 *
 * @example formatCurrency(1250) // "₱1,250.00"
 * @example formatCurrency(99.99, "USD", "en-US") // "$99.99"
 */
export declare const formatCurrency: (amount: number | string, currency?: string, locale?: string) => string;
/**
 * Formats numbers with thousands separators and optional fixed decimal precision.
 *
 * @example formatNumber(1234567.89, 2) // "1,234,567.89"
 */
export declare const formatNumber: (value: number | string, decimals?: number, locale?: string) => string;
/**
 * Formats raw byte counts into human-readable unit strings (e.g., KB, MB, GB).
 *
 * @example formatBytes(1048576) // "1 MB"
 * @example formatBytes(1500, 1) // "1.5 KB"
 */
export declare const formatBytes: (bytes: number, decimals?: number) => string;
/**
 * Formats large numbers into compact human-readable notation (e.g., 1K, 1.5M).
 *
 * @example formatCompactNumber(1500000) // "1.5M"
 */
export declare const formatCompactNumber: (value: number | string, locale?: string) => string;
/**
 * Formats a number as a percentage string.
 *
 * @example formatPercent(0.85) // "85%"
 * @example formatPercent(0.8542, 1) // "85.4%"
 */
export declare const formatPercent: (value: number | string, decimals?: number, locale?: string) => string;
