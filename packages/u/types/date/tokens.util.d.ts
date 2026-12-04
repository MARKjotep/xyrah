/** A token formatter receives the date and the optional locale(s). */
export type TokenFn = (d: Date, locale?: string | string[]) => string;
/** Returns a cached `Intl.DateTimeFormat` for the given options and locale. */
export declare const getFormatter: (opts: Intl.DateTimeFormatOptions, locale?: string | string[]) => Intl.DateTimeFormat;
/**
 * Built-in format tokens. Keys are matched longest-first so `MMMM` wins over
 * `M`. Custom tokens can be added with {@link registerToken}.
 */
export declare const tokenFns: Record<string, TokenFn>;
/**
 * Registers or overrides a custom format token globally.
 *
 * @example registerToken("DoY", (d) => "Day " + getDayOfYear(d))
 */
export declare const registerToken: (token: string, fn: TokenFn) => void;
/** Builds (or returns the cached) token-matching regular expression. */
export declare const ensureTokenRegex: () => RegExp;
