import { adjustDate, type DateAdjustments } from "./calc.util";
import { formatDate } from "./format.util";

/**
 * Enhanced Date class extending the native JavaScript Date object.
 * Provides fluent chainable methods for date manipulations, boundary alignments, and formatting.
 */
export class Dated extends Date {
  constructor(value?: Date | string | number) {
    if (value !== undefined) {
      super(value);
    } else {
      super();
    }
  }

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
  public static get n(): Dated {
    return new Dated(Date.now());
  }

  /**
   * Static helper returning the raw numeric timestamp in milliseconds (standard Date.now behavior).
   *
   * @returns Epoch timestamp in milliseconds
   *
   * @example
   * const start = Dated.timestamp();
   */
  public static get timestamp(): number {
    return Date.now();
  }

  /**
   * Static helper constructor for cleaner instantiations.
   *
   * @example
   * Dated.from("2026-08-22").adjust({ day: 7 }).format("YYYY-MM-DD");
   */
  public static from(value?: Date | string | number): Dated {
    return new Dated(value);
  }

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
  public adjust(adjustments: DateAdjustments): Dated {
    const adjustedNative = adjustDate(this, adjustments);
    return new Dated(adjustedNative);
  }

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
  public format(pattern = "YYYY-MM-DD"): string {
    return formatDate(this, pattern);
  }

  /**
   * Helper method to convert back to a standard native JavaScript Date instance.
   */
  public get toNative(): Date {
    return new Date(this.getTime());
  }
  /**
   * Returns the stored time value in milliseconds since midnight, January 1, 1970 UTC.
   */
  get time() {
    return this.getTime();
  }

  random() {}
}
