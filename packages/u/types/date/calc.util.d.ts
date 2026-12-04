/**
 * Options for relative date manipulation and boundary alignments.
 */
export type DateAdjustments = {
    /** Relative year shift (e.g., `1` for next year, `-1` for last year) */
    year?: number;
    /** Relative month shift (e.g., `1` for next month) */
    month?: number;
    /** Relative day shift (e.g., `7` for +7 days) */
    day?: number;
    /** Relative hour shift */
    hour?: number;
    /** Relative minute shift */
    minute?: number;
    /** Relative second shift */
    second?: number;
    /** Relative quarter shift (1 quarter = 3 months) */
    quarter?: number;
    /** Relative week shift (1 week = 7 days) */
    week?: number;
    /** When true, resets the date to the first day of the month at 00:00:00.000 */
    startOfMonth?: boolean;
    /** When true, sets the date to the last day of the month at 23:59:59.999 */
    endOfMonth?: boolean;
};
/**
 * Returns a new Date object adjusted by relative values or aligned to month
 * boundaries. The input is never mutated.
 *
 * Month, quarter and year shifts are applied together with day-of-month
 * clamping (Jan 31 + 1 month → Feb 28/29), so shifting never silently overflows
 * into the following month.
 *
 * @param date - Source date (Date instance, ISO string, or timestamp)
 * @param adjust - Object containing relative shifts or boundary flags
 * @returns A new adjusted Date instance; invalid inputs yield an invalid Date
 *
 * @example
 * // Add 1 month and align to the end of that month
 * adjustDate(new Date(), { month: 1, endOfMonth: true });
 *
 * @example
 * // Subtract 2 weeks and 3 hours
 * adjustDate(new Date(), { week: -2, hour: -3 });
 */
export declare const adjustDate: (date: Date | string | number, adjust: DateAdjustments) => Date;
/**
 * Immutable helper: adds a number of days to a target date.
 */
export declare const addDays: (date: Date | string | number, days: number) => Date;
/**
 * Immutable helper: subtracts a number of days from a target date.
 */
export declare const subDays: (date: Date | string | number, days: number) => Date;
/**
 * Checks whether a target date or timestamp has passed compared to
 * `Date.now()`. Invalid dates are treated as expired.
 */
export declare const isExpired: (date: Date | string | number) => boolean;
/**
 * Checks whether a date falls inclusively between start and end boundaries.
 * Invalid inputs return `false`.
 */
export declare const isBetween: (target: Date | string | number, start: Date | string | number, end: Date | string | number) => boolean;
/**
 * Result structure returned by {@link diffDate}.
 */
export type DateDiffResult = {
    /** Whole days in the difference. */
    days: number;
    /** Remaining whole hours after days. */
    hours: number;
    /** Remaining whole minutes after hours. */
    minutes: number;
    /** Remaining whole seconds after minutes. */
    seconds: number;
    /** Remaining milliseconds after seconds. */
    milliseconds: number;
    /** Absolute difference in milliseconds. */
    totalMilliseconds: number;
};
/**
 * Calculates the absolute duration difference between two dates, broken into
 * whole units.
 *
 * @example
 * diffDate("2026-08-01", "2026-08-22")
 * // { days: 21, hours: 0, minutes: 0, seconds: 0, milliseconds: 0, totalMilliseconds: 1814400000 }
 */
export declare const diffDate: (start: Date | string | number, end: Date | string | number) => DateDiffResult;
/**
 * Generates a random Date instance falling inclusively between two dates.
 * Invalid bounds yield an invalid Date.
 *
 * @example
 * randomDate("2026-01-01", "2026-12-31") // Date instance in 2026
 */
export declare const randomDate: (start: Date | string | number, end: Date | string | number) => Date;
/**
 * Calculates the raw difference between two dates in milliseconds.
 * Returns an absolute value by default, or a signed one when `absolute` is
 * `false` (positive when `end` is after `start`). Invalid dates return `0`.
 *
 * @example dateDiffMs("2026-08-01", "2026-08-22") // 1814400000
 */
export declare const dateDiffMs: (start: Date | string | number, end: Date | string | number, absolute?: boolean) => number;
/**
 * Calculates the difference between two dates in total days.
 * Truncates towards zero unless `float` is `true`.
 *
 * @example dateDiffDays("2026-08-01", "2026-08-22") // 21
 */
export declare const dateDiffDays: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total hours.
 *
 * @example dateDiffHours("2026-08-22T00:00:00", "2026-08-22T12:30:00") // 12
 */
export declare const dateDiffHours: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total minutes.
 *
 * @example dateDiffMinutes("2026-08-22T10:00:00", "2026-08-22T10:45:00") // 45
 */
export declare const dateDiffMinutes: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total seconds.
 */
export declare const dateDiffSeconds: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
