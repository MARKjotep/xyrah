/** A token formatter receives the date and the optional locale(s). */
export type TokenFn = (d: Date, locale?: string | string[]) => string;

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

// Cache Intl.DateTimeFormat instances by options + locale key.
const intlCache = new Map<string, Intl.DateTimeFormat>();

/** Returns a cached `Intl.DateTimeFormat` for the given options and locale. */
export const getFormatter = (
  opts: Intl.DateTimeFormatOptions,
  locale?: string | string[],
): Intl.DateTimeFormat => {
  const key = JSON.stringify({ locale, ...opts });
  let fmt = intlCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, opts);
    intlCache.set(key, fmt);
  }
  return fmt;
};

/**
 * Built-in format tokens. Keys are matched longest-first so `MMMM` wins over
 * `M`. Custom tokens can be added with {@link registerToken}.
 */
export const tokenFns: Record<string, TokenFn> = {
  // Year
  YYYY: (d) => String(d.getFullYear()),
  YY: (d) => pad(d.getFullYear() % 100),

  // Month
  MMMM: (d, locale) => getFormatter({ month: "long" }, locale).format(d),
  MMM: (d, locale) => getFormatter({ month: "short" }, locale).format(d),
  MM: (d) => pad(d.getMonth() + 1),
  M: (d) => String(d.getMonth() + 1),

  // Weekday
  dddd: (d, locale) => getFormatter({ weekday: "long" }, locale).format(d),
  ddd: (d, locale) => getFormatter({ weekday: "short" }, locale).format(d),

  // Day of month
  DD: (d) => pad(d.getDate()),
  D: (d) => String(d.getDate()),

  // Hours, minutes, seconds
  HH: (d) => pad(d.getHours()),
  H: (d) => String(d.getHours()),
  hh: (d) => pad(d.getHours() % 12 || 12),
  h: (d) => String(d.getHours() % 12 || 12),

  // AM / PM
  A: (d, locale) => {
    const parts = getFormatter(
      { hour: "numeric", hour12: true },
      locale,
    ).formatToParts(d);
    return (
      parts.find((part) => part.type === "dayPeriod")?.value ??
      (d.getHours() < 12 ? "AM" : "PM")
    ).toUpperCase();
  },
  a: (d, locale) => {
    const parts = getFormatter(
      { hour: "numeric", hour12: true },
      locale,
    ).formatToParts(d);
    return (
      parts.find((part) => part.type === "dayPeriod")?.value ??
      (d.getHours() < 12 ? "AM" : "PM")
    ).toLowerCase();
  },

  mm: (d) => pad(d.getMinutes()),
  m: (d) => String(d.getMinutes()),
  ss: (d) => pad(d.getSeconds()),
  s: (d) => String(d.getSeconds()),
  SSS: (d) => pad(d.getMilliseconds(), 3),

  // Quarter & day of year
  Q: (d) => String(Math.floor(d.getMonth() / 3) + 1),
  DoY: (d) => {
    // Use UTC date components so DST transitions cannot shift the result.
    const start = Date.UTC(d.getFullYear(), 0, 1);
    const current = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return String(Math.floor((current - start) / 86_400_000) + 1);
  },
};

// Module-scoped so multiple copies of the package cannot clobber a shared
// global. `registerToken` resets it.
let tokenRegex: RegExp | null = null;

/**
 * Registers or overrides a custom format token globally.
 *
 * @example registerToken("DoY", (d) => "Day " + getDayOfYear(d))
 */
export const registerToken = (token: string, fn: TokenFn): void => {
  if (!token) throw new TypeError("Token name must be a non-empty string");
  tokenFns[token] = fn;
  tokenRegex = null;
};

/** Builds (or returns the cached) token-matching regular expression. */
export const ensureTokenRegex = (): RegExp => {
  if (tokenRegex) return tokenRegex;

  const pattern = Object.keys(tokenFns)
    .sort((a, b) => b.length - a.length)
    .map((token) => token.replace(/([.*+?^${}()|[\]\\])/g, "\\$1"))
    .join("|");

  tokenRegex = new RegExp(pattern, "g");
  return tokenRegex;
};
