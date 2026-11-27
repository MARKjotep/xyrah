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
export const formatCurrency = (
  amount: number | string,
  currency = "PHP",
  locale = "en-PH",
): string => {
  const num = Number(amount);
  if (Number.isNaN(num)) return "";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(num);
};

/**
 * Formats numbers with thousands separators and optional fixed decimal precision.
 *
 * @example formatNumber(1234567.89, 2) // "1,234,567.89"
 */
export const formatNumber = (
  value: number | string,
  decimals?: number,
  locale = "en-US",
): string => {
  const num = Number(value);
  if (Number.isNaN(num)) return "";

  const options: Intl.NumberFormatOptions = {};
  if (decimals !== undefined) {
    options.minimumFractionDigits = decimals;
    options.maximumFractionDigits = decimals;
  }

  return new Intl.NumberFormat(locale, options).format(num);
};

/**
 * Formats raw byte counts into human-readable unit strings (e.g., KB, MB, GB).
 *
 * @example formatBytes(1048576) // "1 MB"
 * @example formatBytes(1500, 1) // "1.5 KB"
 */
export const formatBytes = (bytes: number, decimals = 2): string => {
  if (bytes <= 0 || Number.isNaN(bytes)) return "0 Bytes";

  const k = 1024;
  const dm = Math.max(0, decimals);
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  const size = sizes[i];
  if (!size) return `${bytes} Bytes`;

  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(dm));
  return `${val} ${size}`;
};

/**
 * Formats large numbers into compact human-readable notation (e.g., 1K, 1.5M).
 *
 * @example formatCompactNumber(1500000) // "1.5M"
 */
export const formatCompactNumber = (
  value: number | string,
  locale = "en-US",
): string => {
  const num = Number(value);
  if (Number.isNaN(num)) return "";
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    compactDisplay: "short",
  }).format(num);
};

/**
 * Formats a number as a percentage string.
 *
 * @example formatPercent(0.85) // "85%"
 * @example formatPercent(0.8542, 1) // "85.4%"
 */
export const formatPercent = (
  value: number | string,
  decimals = 0,
  locale = "en-US",
): string => {
  const num = Number(value);
  if (Number.isNaN(num)) return "";
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
};
