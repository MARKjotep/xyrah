/** Clamps a requested fraction-digit count to a safe Intl range. */
const normalizeDecimals = (value: number | undefined): number | undefined =>
  value === undefined || !Number.isFinite(value)
    ? undefined
    : Math.min(20, Math.max(0, Math.floor(value)));

/**
 * Formats a numeric value into a localized currency string using
 * `Intl.NumberFormat`.
 *
 * Returns an empty string for non-numeric input or an unsupported currency code.
 *
 * @param amount - Number or numeric string to convert
 * @param currency - ISO 4217 currency code (default: `"PHP"`)
 * @param locale - BCP 47 language tag (default: `"en-PH"`)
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
  if (!Number.isFinite(num)) return "";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).format(num);
  } catch {
    return "";
  }
};

/**
 * Formats numbers with thousands separators and optional fixed decimal
 * precision.
 *
 * @example formatNumber(1234567.89, 2) // "1,234,567.89"
 */
export const formatNumber = (
  value: number | string,
  decimals?: number,
  locale = "en-US",
): string => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";

  const fractionDigits = normalizeDecimals(decimals);
  const options: Intl.NumberFormatOptions = {};
  if (fractionDigits !== undefined) {
    options.minimumFractionDigits = fractionDigits;
    options.maximumFractionDigits = fractionDigits;
  }

  return new Intl.NumberFormat(locale, options).format(num);
};

/**
 * Formats raw byte counts into human-readable unit strings (KB, MB, GB, …).
 *
 * @example formatBytes(1_048_576) // "1 MB"
 * @example formatBytes(1500, 1) // "1.5 KB"
 */
export const formatBytes = (bytes: number, decimals = 2): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 Bytes";

  const k = 1024;
  const dm = Math.min(20, Math.max(0, Math.floor(decimals)));
  const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB", "EB"];
  const index = Math.min(
    sizes.length - 1,
    Math.max(0, Math.floor(Math.log(bytes) / Math.log(k))),
  );
  const size = sizes[index] ?? "Bytes";

  const val = parseFloat((bytes / Math.pow(k, index)).toFixed(dm));
  return `${val} ${size}`;
};

/**
 * Formats large numbers into compact human-readable notation (e.g., 1K, 1.5M).
 *
 * @example formatCompactNumber(1_500_000) // "1.5M"
 */
export const formatCompactNumber = (
  value: number | string,
  locale = "en-US",
): string => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    compactDisplay: "short",
  }).format(num);
};

/**
 * Formats a ratio as a percentage string. The input is a ratio (`0.85` → 85%),
 * not an already-scaled percentage.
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
  if (!Number.isFinite(num)) return "";
  const fractionDigits = normalizeDecimals(decimals) ?? 0;
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(num);
};
