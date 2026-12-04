/**
 * Formats milliseconds into a human-readable duration string (e.g., "2h 15m
 * 30s"). Values below one second are rendered in milliseconds.
 *
 * @example formatDuration(8_130_000) // "2h 15m 30s"
 * @example formatDuration(500) // "500ms"
 */
export declare const formatDuration: (ms: number) => string;
/**
 * Formats milliseconds into a digital clock format (e.g., "02:15:30" or
 * "15:30"). Invalid or non-positive values render as "00:00".
 *
 * @example formatClock(8_130_000) // "02:15:30"
 * @example formatClock(93_000) // "01:33"
 */
export declare const formatClock: (ms: number) => string;
