import { tokenFns, ensureTokenRegex } from "./tokens.util";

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
export const formatDate = (
  date: number | string | Date,
  pattern = "YYYY-MM-DD HH:mm:ss",
  locale?: string | string[],
): string => {
  const d =
    typeof date === "object" && date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";

  const re = ensureTokenRegex();
  const callCache = new Map<string, string>();

  return pattern.replace(re, (tok) => {
    const cached = callCache.get(tok);
    if (cached !== undefined) return cached;

    const fn = tokenFns[tok];
    const out = fn ? fn(d, locale) : tok;
    callCache.set(tok, out);
    return out;
  });
};

/**
 * Returns a human-readable relative time string ("2 hours ago", "in 1 day").
 *
 * @param date - Target date, ISO string or timestamp
 * @param locale - BCP 47 locale used by `Intl.RelativeTimeFormat` (default: `"en-US"`)
 *
 * @example timeAgo(new Date(Date.now() - 3_600_000)) // "1 hour ago"
 */
export const timeAgo = (
  date: Date | string | number,
  locale = "en-US",
): string => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";

  const elapsedMs = d.getTime() - Date.now();
  const elapsedSec = Math.round(elapsedMs / 1000);

  if (Math.abs(elapsedSec) < 10) return "just now";

  const units: { unit: Intl.RelativeTimeFormatUnit; seconds: number }[] = [
    { unit: "year", seconds: 31_536_000 },
    { unit: "month", seconds: 2_592_000 },
    { unit: "week", seconds: 604_800 },
    { unit: "day", seconds: 86_400 },
    { unit: "hour", seconds: 3_600 },
    { unit: "minute", seconds: 60 },
    { unit: "second", seconds: 1 },
  ];

  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  for (const { unit, seconds } of units) {
    if (Math.abs(elapsedSec) >= seconds || unit === "second") {
      return rtf.format(Math.round(elapsedSec / seconds), unit);
    }
  }

  return "";
};

/**
 * Returns the UTC calendar date as `YYYY-MM-DD`.
 *
 * Uses UTC like `Date#toISOString()`, so callers in other time zones should
 * format explicitly when local time is required.
 *
 * @example toIsoDateString(new Date()) // "2026-08-22"
 */
export const toIsoDateString = (date: Date | string | number): string => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
};
