import { adjustDate, type DateAdjustments } from "./calc.util";
import { formatDate } from "./format.util";

/**
 * Enhanced Date class extending the native JavaScript Date object.
 * Provides fluent chainable methods for date manipulations, boundary
 * alignments, and formatting.
 *
 * @example
 * const nextWeek = Dated.n.adjust({ week: 1 });
 * nextWeek.format("YYYY-MM-DD");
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
   * Static factory returning a `Dated` instance for the current time.
   *
   * Named `n` to avoid overriding the inherited numeric `Date.now()`. Use
   * `Dated.from(Date.now())` when an explicit timestamp is clearer.
   *
   * @example Dated.n.format("YYYY-MM-DD HH:mm:ss");
   */
  public static get n(): Dated {
    return new Dated(Date.now());
  }

  /**
   * Raw numeric timestamp in milliseconds (same as `Date.now()`).
   *
   * @example const start = Dated.timestamp;
   */
  public static get timestamp(): number {
    return Date.now();
  }

  /**
   * Static factory for cleaner instantiations.
   *
   * @example Dated.from("2026-08-22").adjust({ day: 7 }).format("YYYY-MM-DD");
   */
  public static from(value?: Date | string | number): Dated {
    return new Dated(value);
  }

  /**
   * Returns a new `Dated` adjusted by relative values or aligned to month
   * boundaries. The source instance is not mutated.
   *
   * @example
   * Dated.n.adjust({ month: 1, endOfMonth: true });
   *
   * @example
   * Dated.n.adjust({ week: -2, hour: -3 });
   */
  public adjust(adjustments: DateAdjustments): Dated {
    return new Dated(adjustDate(this, adjustments));
  }

  /**
   * Formats the date using token patterns.
   *
   * ### Available tokens
   * - `YYYY, YY` — Year
   * - `MMMM, MMM, MM, M` — Month
   * - `dddd, ddd` — Weekday
   * - `DD, D` — Day of month
   * - `HH, H, hh, h` — Hour
   * - `mm, m` — Minute
   * - `ss, s` — Second
   * - `SSS` — Millisecond
   * - `A, a` — AM/PM
   * - `Q` — Quarter
   * - `DoY` — Day of year
   *
   * Note that tokens are matched greedily inside the literal pattern; wrap
   * literal text in words that do not collide with single-letter tokens.
   *
   * @param pattern - Format string with tokens (default: `"YYYY-MM-DD"`)
   * @param locale - Optional locale or list of locales (default: system locale)
   */
  public format(pattern = "YYYY-MM-DD", locale?: string | string[]): string {
    return formatDate(this, pattern, locale);
  }

  /** Converts this value to a plain native `Date` instance. */
  public get toNative(): Date {
    return new Date(this.getTime());
  }

  /** Milliseconds since the Unix epoch (alias of `getTime()`). */
  get time(): number {
    return this.getTime();
  }
}
