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

/** Number of days in a given month (month is zero-based). */
const daysInMonth = (year: number, month: number): number =>
  new Date(year, month + 1, 0).getDate();

/**
 * Adds a number of months while clamping the day of month.
 *
 * JavaScript's `Date#setMonth` overflows: `Jan 31 + 1 month` becomes `Mar 3`.
 * Clamping yields `Feb 28/29`, which is the behaviour most callers expect from
 * "one month later".
 */
const addMonthsClamped = (date: Date, months: number): void => {
  if (!months) return;
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, daysInMonth(date.getFullYear(), date.getMonth())));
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
export const adjustDate = (
  date: Date | string | number,
  adjust: DateAdjustments,
): Date => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return new Date(NaN);

  const totalMonths =
    (adjust.year ?? 0) * 12 + (adjust.quarter ?? 0) * 3 + (adjust.month ?? 0);
  addMonthsClamped(d, totalMonths);

  if (adjust.week) {
    d.setDate(d.getDate() + adjust.week * 7);
  }

  if (adjust.day) {
    d.setDate(d.getDate() + adjust.day);
  }

  if (adjust.hour) {
    d.setHours(d.getHours() + adjust.hour);
  }

  if (adjust.minute) {
    d.setMinutes(d.getMinutes() + adjust.minute);
  }

  if (adjust.second) {
    d.setSeconds(d.getSeconds() + adjust.second);
  }

  if (adjust.startOfMonth) {
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
  }

  if (adjust.endOfMonth) {
    // Day 0 of the following month is the last day of the current month.
    d.setMonth(d.getMonth() + 1, 0);
    d.setHours(23, 59, 59, 999);
  }

  return d;
};

/**
 * Immutable helper: adds a number of days to a target date.
 */
export const addDays = (date: Date | string | number, days: number): Date => {
  return adjustDate(date, { day: days });
};

/**
 * Immutable helper: subtracts a number of days from a target date.
 */
export const subDays = (date: Date | string | number, days: number): Date => {
  return adjustDate(date, { day: -days });
};

/**
 * Checks whether a target date or timestamp has passed compared to
 * `Date.now()`. Invalid dates are treated as expired.
 */
export const isExpired = (date: Date | string | number): boolean => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return true;
  return d.getTime() < Date.now();
};

/**
 * Checks whether a date falls inclusively between start and end boundaries.
 * Invalid inputs return `false`.
 */
export const isBetween = (
  target: Date | string | number,
  start: Date | string | number,
  end: Date | string | number,
): boolean => {
  const t = new Date(target).getTime();
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();

  if (Number.isNaN(t) || Number.isNaN(s) || Number.isNaN(e)) return false;
  return t >= s && t <= e;
};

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
export const diffDate = (
  start: Date | string | number,
  end: Date | string | number,
): DateDiffResult => {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();

  if (Number.isNaN(s) || Number.isNaN(e)) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      milliseconds: 0,
      totalMilliseconds: 0,
    };
  }

  const totalMs = Math.abs(e - s);

  const days = Math.floor(totalMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor(
    (totalMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
  );
  const minutes = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((totalMs % (1000 * 60)) / 1000);
  const milliseconds = totalMs % 1000;

  return {
    days,
    hours,
    minutes,
    seconds,
    milliseconds,
    totalMilliseconds: totalMs,
  };
};

/**
 * Generates a random Date instance falling inclusively between two dates.
 * Invalid bounds yield an invalid Date.
 *
 * @example
 * randomDate("2026-01-01", "2026-12-31") // Date instance in 2026
 */
export const randomDate = (
  start: Date | string | number,
  end: Date | string | number,
): Date => {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();

  if (Number.isNaN(s) || Number.isNaN(e)) return new Date(NaN);

  const min = Math.min(s, e);
  const max = Math.max(s, e);

  return new Date(min + Math.random() * (max - min));
};

/**
 * Calculates the raw difference between two dates in milliseconds.
 * Returns an absolute value by default, or a signed one when `absolute` is
 * `false` (positive when `end` is after `start`). Invalid dates return `0`.
 *
 * @example dateDiffMs("2026-08-01", "2026-08-22") // 1814400000
 */
export const dateDiffMs = (
  start: Date | string | number,
  end: Date | string | number,
  absolute = true,
): number => {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();

  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  const diff = e - s;
  return absolute ? Math.abs(diff) : diff;
};

/**
 * Calculates the difference between two dates in total days.
 * Truncates towards zero unless `float` is `true`.
 *
 * @example dateDiffDays("2026-08-01", "2026-08-22") // 21
 */
export const dateDiffDays = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const days = dateDiffMs(start, end) / (1000 * 60 * 60 * 24);
  return float ? days : Math.floor(days);
};

/**
 * Calculates the difference between two dates in total hours.
 *
 * @example dateDiffHours("2026-08-22T00:00:00", "2026-08-22T12:30:00") // 12
 */
export const dateDiffHours = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const hours = dateDiffMs(start, end) / (1000 * 60 * 60);
  return float ? hours : Math.floor(hours);
};

/**
 * Calculates the difference between two dates in total minutes.
 *
 * @example dateDiffMinutes("2026-08-22T10:00:00", "2026-08-22T10:45:00") // 45
 */
export const dateDiffMinutes = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const minutes = dateDiffMs(start, end) / (1000 * 60);
  return float ? minutes : Math.floor(minutes);
};

/**
 * Calculates the difference between two dates in total seconds.
 */
export const dateDiffSeconds = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const seconds = dateDiffMs(start, end) / 1000;
  return float ? seconds : Math.floor(seconds);
};
