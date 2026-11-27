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
export const adjustDate = (
  date: Date | string | number,
  adjust: DateAdjustments,
): Date => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return new Date(NaN);

  if (adjust.year) {
    d.setFullYear(d.getFullYear() + adjust.year);
  }

  if (adjust.quarter) {
    d.setMonth(d.getMonth() + adjust.quarter * 3);
  }

  if (adjust.month) {
    d.setMonth(d.getMonth() + adjust.month);
  }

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
    // Setting day to 0 of the following month safely gets the last day of the target month
    d.setMonth(d.getMonth() + 1, 0);
    d.setHours(23, 59, 59, 999);
  }

  return d;
};

/**
 * Immutable helper: adds specified number of days to a target date.
 */
export const addDays = (date: Date | string | number, days: number): Date => {
  return adjustDate(date, { day: days });
};

/**
 * Immutable helper: subtracts specified number of days from a target date.
 */
export const subDays = (date: Date | string | number, days: number): Date => {
  return adjustDate(date, { day: -days });
};

/**
 * Checks whether a target date or timestamp has passed compared to execution time.
 */
export const isExpired = (date: Date | string | number): boolean => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return true;
  return d.getTime() < Date.now();
};

/**
 * Checks whether a date falls inclusively between start and end boundaries.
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
 *
 * @param start - Lower boundary date
 * @param end - Upper boundary date
 * @returns A new random Date object between start and end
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

  const randomTime = min + Math.random() * (max - min);
  return new Date(randomTime);
};

// ---  ---------------------------------------------------------------

/**
 * Calculates the raw difference between two dates in milliseconds.
 * Returns a positive number by default (absolute diff), or signed if absolute is false.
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
 * @example dateDiffDays("2026-08-01", "2026-08-22") // 21
 */
export const dateDiffDays = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const ms = dateDiffMs(start, end);
  const days = ms / (1000 * 60 * 60 * 24);
  return float ? days : Math.floor(days);
};

/**
 * Calculates the difference between two dates in total hours.
 * @example dateDiffHours("2026-08-22T00:00:00", "2026-08-22T12:30:00") // 12
 */
export const dateDiffHours = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const ms = dateDiffMs(start, end);
  const hours = ms / (1000 * 60 * 60);
  return float ? hours : Math.floor(hours);
};

/**
 * Calculates the difference between two dates in total minutes.
 * @example dateDiffMinutes("2026-08-22T10:00:00", "2026-08-22T10:45:00") // 45
 */
export const dateDiffMinutes = (
  start: Date | string | number,
  end: Date | string | number,
  float = false,
): number => {
  const ms = dateDiffMs(start, end);
  const minutes = ms / (1000 * 60);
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
  const ms = dateDiffMs(start, end);
  const seconds = ms / 1000;
  return float ? seconds : Math.floor(seconds);
};
