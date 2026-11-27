export type TokenFn = (d: Date, locale?: string | string[]) => string;

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

// Cache Intl.DateTimeFormat instances by options + locale key
const intlCache = new Map<string, Intl.DateTimeFormat>();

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

  // Hours, Minutes, Seconds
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
      parts.find((p) => p.type === "dayPeriod")?.value ??
      (d.getHours() < 12 ? "AM" : "PM")
    ).toUpperCase();
  },
  a: (d, locale) => {
    const parts = getFormatter(
      { hour: "numeric", hour12: true },
      locale,
    ).formatToParts(d);
    return (
      parts.find((p) => p.type === "dayPeriod")?.value ??
      (d.getHours() < 12 ? "AM" : "PM")
    ).toLowerCase();
  },

  mm: (d) => pad(d.getMinutes()),
  m: (d) => String(d.getMinutes()),
  ss: (d) => pad(d.getSeconds()),
  s: (d) => String(d.getSeconds()),
  SSS: (d) => pad(d.getMilliseconds(), 3),

  // Quarter & Day of Year
  Q: (d) => String(Math.floor(d.getMonth() / 3) + 1),
  DoY: (d) => {
    const start = new Date(d.getFullYear(), 0, 1);
    const diff = Math.floor((+d - +start) / 86400000) + 1;
    return String(diff);
  },
};

/**
 * Registers or overrides a custom format token globally.
 * @example registerToken("DoY", (d) => "Day " + getDayOfYear(d))
 */
export const registerToken = (token: string, fn: TokenFn): void => {
  tokenFns[token] = fn;
  (globalThis as any).__dateTokenRegex = null;
};

export const ensureTokenRegex = (): RegExp => {
  if ((globalThis as any).__dateTokenRegex) {
    return (globalThis as any).__dateTokenRegex as RegExp;
  }
  const re = new RegExp(
    Object.keys(tokenFns)
      .sort((a, b) => b.length - a.length)
      .map((t) => t.replace(/([.*+?^${}()|[\]\\])/g, "\\$1"))
      .join("|"),
    "g",
  );
  (globalThis as any).__dateTokenRegex = re;
  return re;
};
