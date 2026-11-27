/**
 * Capitalizes the first letter of a string.
 *
 * @example capitalize("hello world") // "Hello world"
 */
export const capitalize = (str: string): string => {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
};

/**
 * Capitalizes the first letter of every word in a string.
 *
 * @example toTitleCase("hello world again") // "Hello World Again"
 */
export const toTitleCase = (str: string): string => {
  if (!str) return "";
  return str.replace(
    /\w\S*/g,
    (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase(),
  );
};

/**
 * Truncates a string to a specified max length and appends an ellipsis.
 *
 * @example truncate("This is a long sentence", 10) // "This is a..."
 */
export const truncate = (
  str: string,
  maxLength: number,
  suffix = "...",
): string => {
  if (!str || str.length <= maxLength) return str;
  return str.slice(0, Math.max(0, maxLength - suffix.length)) + suffix;
};

/**
 * Formats a raw phone string into a standard international format.
 *
 * @example formatPhone("09171234567", "+63") // "+63 917 123 4567"
 */
export const formatPhone = (phone: string, countryCode = "+63"): string => {
  if (!phone) return "";
  const cleaned = phone.replace(/\D/g, "");

  // Local PH mobile number format (e.g., 09171234567 -> +63 917 123 4567)
  if (cleaned.length === 11 && cleaned.startsWith("0")) {
    const p1 = cleaned.slice(1, 4);
    const p2 = cleaned.slice(4, 7);
    const p3 = cleaned.slice(7);
    return `${countryCode} ${p1} ${p2} ${p3}`;
  }

  return phone;
};
