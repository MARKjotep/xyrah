/**
 * Formats milliseconds into a human-readable duration string (e.g., "2h 15m 30s").
 *
 * @example formatDuration(8130000) // "2h 15m 30s"
 */
export const formatDuration = (ms: number): string => {
  if (ms <= 0 || Number.isNaN(ms)) return "0s";

  const seconds = Math.floor((ms / 1000) % 60);
  const minutes = Math.floor((ms / (1000 * 60)) % 60);
  const hours = Math.floor(ms / (1000 * 60 * 60));

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);

  return parts.join(" ");
};

/**
 * Formats milliseconds into a digital clock format (e.g., "02:15:30" or "15:30").
 *
 * @example formatClock(8130000) // "02:15:30"
 * @example formatClock(93000) // "01:33"
 */
export const formatClock = (ms: number): string => {
  if (ms <= 0 || Number.isNaN(ms)) return "00:00";

  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, "0");

  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
};
