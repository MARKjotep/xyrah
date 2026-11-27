import { type DateAdjustments } from "./calc.util";
/**
 * Enhanced Date class extending the native JavaScript Date object.
 * Provides fluent chainable methods for date manipulations, boundary alignments, and formatting.
 */
export declare class Dated extends Date {
    constructor(value?: Date | string | number);
    /**
     * Static factory method returning a `Dated` instance initialized to the current time.
     * Enables direct method chaining like `Dated.now().format()`.
     *
     * @returns A new `Dated` instance for current time
     *
     * @example
     * Dated.now().format("YYYY-MM-DD HH:mm:ss");
     * Dated.now().adjust({ day: 7 });
     */
    static get n(): Dated;
    /**
     * Static helper returning the raw numeric timestamp in milliseconds (standard Date.now behavior).
     *
     * @returns Epoch timestamp in milliseconds
     *
     * @example
     * const start = Dated.timestamp();
     */
    static get timestamp(): number;
    /**
     * Static helper constructor for cleaner instantiations.
     *
     * @example
     * Dated.from("2026-08-22").adjust({ day: 7 }).format("YYYY-MM-DD");
     */
    static from(value?: Date | string | number): Dated;
    /**
     * Returns a new Date object adjusted by relative values or aligned to month boundaries.
     * Operates immutably without mutating the source input.
     *
     * @param date - Source date (Date instance, ISO string, or timestamp)
     * @param adjust - Object containing relative shifts or boundary flags
     * @returns A new adjusted Date instance
     *
     * @example
     * // Add 1 month and align to the end of that month
     * adjustDate(new Date(), { month: 1, endOfMonth: true });
     *
     * @example
     * // Subtract 2 weeks and 3 hours
     * adjustDate(new Date(), { week: -2, hour: -3 });
     */
    adjust(adjustments: DateAdjustments): Dated;
    /**
     *
     * * Format a date using tokens.
     *
     * ### Available tokens:
     * - `YYYY, YY` —— Year
     * - `MMMM, MMM, MM, M` —— Month
     * - `dddd, ddd` —— Weekday
     * - `DD, D` —— Day of Month
     * - `HH, H, hh, h` —— Hour
     * - `mm, m` —— Minute
     * - `ss, s` —— Second
     * - `SSS` —— Millisecond
     * - `A, a` —— AM/PM
     * - `Q` —— Quarter
     * - `DoY` —— Day of Year
     * @param pattern - Format string with tokens (default: `"YYYY-MM-DD HH:mm:ss"`)
     * @param locale - Optional locale or array of locales (default: system locale)
     */
    format(pattern?: string): string;
    /**
     * Helper method to convert back to a standard native JavaScript Date instance.
     */
    get toNative(): Date;
    /**
     * Returns the stored time value in milliseconds since midnight, January 1, 1970 UTC.
     */
    get time(): number;
    random(): void;
}
