import { tokenFns, ensureTokenRegex } from "./tokens.util";

/**
 * Formats a date using custom token patterns or falls back to system locale formatting.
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
    if (callCache.has(tok)) return callCache.get(tok)!;
    const fn = tokenFns[tok];
    const out = fn ? fn(d, locale) : tok;
    callCache.set(tok, out);
    return out;
  });
};

/**
 * Returns a human-readable relative time string ("2 hours ago", "just now").
 * @example timeAgo(new Date(Date.now() - 3600000)) // "1 hour ago"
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
    { unit: "year", seconds: 31536000 },
    { unit: "month", seconds: 2592000 },
    { unit: "week", seconds: 604800 },
    { unit: "day", seconds: 86400 },
    { unit: "hour", seconds: 3600 },
    { unit: "minute", seconds: 60 },
    { unit: "second", seconds: 1 },
  ];

  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  for (const { unit, seconds } of units) {
    if (Math.abs(elapsedSec) >= seconds || unit === "second") {
      const value = Math.round(elapsedSec / seconds);
      return rtf.format(value, unit);
    }
  }

  return "";
};

/**
 * Returns an ISO date string formatted as 'YYYY-MM-DD'.
 * @example toIsoDateString(new Date()) // "2026-08-22"
 */
export const toIsoDateString = (date: Date | string | number): string => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0] ?? "";
};
