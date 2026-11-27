/**
 * Formats milliseconds into a human-readable duration string (e.g., "2h 15m 30s").
 *
 * @example formatDuration(8130000) // "2h 15m 30s"
 */
export declare const formatDuration: (ms: number) => string;
/**
 * Formats milliseconds into a digital clock format (e.g., "02:15:30" or "15:30").
 *
 * @example formatClock(8130000) // "02:15:30"
 * @example formatClock(93000) // "01:33"
 */
export declare const formatClock: (ms: number) => string;
