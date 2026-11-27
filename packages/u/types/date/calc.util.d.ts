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
export declare const adjustDate: (date: Date | string | number, adjust: DateAdjustments) => Date;
/**
 * Immutable helper: adds specified number of days to a target date.
 */
export declare const addDays: (date: Date | string | number, days: number) => Date;
/**
 * Immutable helper: subtracts specified number of days from a target date.
 */
export declare const subDays: (date: Date | string | number, days: number) => Date;
/**
 * Checks whether a target date or timestamp has passed compared to execution time.
 */
export declare const isExpired: (date: Date | string | number) => boolean;
/**
 * Checks whether a date falls inclusively between start and end boundaries.
 */
export declare const isBetween: (target: Date | string | number, start: Date | string | number, end: Date | string | number) => boolean;
/**
 * Result structure returned by `diffDate`.
 */
export type DateDiffResult = {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    milliseconds: number;
    totalMilliseconds: number;
};
/**
 * Calculates the exact duration difference between two dates.
 * Returns absolute unit values along with the total millisecond difference.
 *
 * @param start - Starting date or timestamp
 * @param end - Ending date or timestamp
 * @returns Object breaking down the duration into days, hours, minutes, seconds, and total MS
 *
 * @example
 * diffDate("2026-08-01", "2026-08-22")
 * // { days: 21, hours: 0, minutes: 0, seconds: 0, milliseconds: 0, totalMilliseconds: 1814400000 }
 */
export declare const diffDate: (start: Date | string | number, end: Date | string | number) => DateDiffResult;
/**
 * Generates a random Date instance falling inclusively between two dates.
 *
 * @param start - Lower boundary date
 * @param end - Upper boundary date
 * @returns A new random Date object between start and end
 *
 * @example
 * randomDate("2026-01-01", "2026-12-31") // Date instance in 2026
 */
export declare const randomDate: (start: Date | string | number, end: Date | string | number) => Date;
/**
 * Calculates the raw difference between two dates in milliseconds.
 * Returns a positive number by default (absolute diff), or signed if absolute is false.
 *
 * @example dateDiffMs("2026-08-01", "2026-08-22") // 1814400000
 */
export declare const dateDiffMs: (start: Date | string | number, end: Date | string | number, absolute?: boolean) => number;
/**
 * Calculates the difference between two dates in total days.
 * @example dateDiffDays("2026-08-01", "2026-08-22") // 21
 */
export declare const dateDiffDays: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total hours.
 * @example dateDiffHours("2026-08-22T00:00:00", "2026-08-22T12:30:00") // 12
 */
export declare const dateDiffHours: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total minutes.
 * @example dateDiffMinutes("2026-08-22T10:00:00", "2026-08-22T10:45:00") // 45
 */
export declare const dateDiffMinutes: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
/**
 * Calculates the difference between two dates in total seconds.
 */
export declare const dateDiffSeconds: (start: Date | string | number, end: Date | string | number, float?: boolean) => number;
