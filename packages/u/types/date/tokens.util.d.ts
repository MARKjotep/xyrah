export type TokenFn = (d: Date, locale?: string | string[]) => string;
export declare const getFormatter: (opts: Intl.DateTimeFormatOptions, locale?: string | string[]) => Intl.DateTimeFormat;
export declare const tokenFns: Record<string, TokenFn>;
/**
 * Registers or overrides a custom format token globally.
 * @example registerToken("DoY", (d) => "Day " + getDayOfYear(d))
 */
export declare const registerToken: (token: string, fn: TokenFn) => void;
export declare const ensureTokenRegex: () => RegExp;
