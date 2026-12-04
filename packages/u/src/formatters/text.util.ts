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
 * Truncates a string to a maximum length and appends an ellipsis.
 *
 * When `maxLength` is not longer than the suffix, the result is the truncated
 * source (no suffix) so the output never exceeds `maxLength`.
 *
 * @example truncate("This is a long sentence", 13) // "This is a..."
 */
export const truncate = (
  str: string,
  maxLength: number,
  suffix = "...",
): string => {
  if (!str || maxLength <= 0) return "";
  if (str.length <= maxLength) return str;
  if (maxLength <= suffix.length) return str.slice(0, maxLength);
  return str.slice(0, maxLength - suffix.length) + suffix;
};

/**
 * Formats a phone number into a readable international shape.
 *
 * Understands Philippine mobile numbers in local (`0917…`) and international
 * (`+63917…`, `63917…`) form. Other input is returned unchanged.
 *
 * @example formatPhone("09171234567", "+63") // "+63 917 123 4567"
 * @example formatPhone("+639171234567") // "+63 917 123 4567"
 */
export const formatPhone = (phone: string, countryCode = "+63"): string => {
  if (!phone) return "";

  const digits = phone.replace(/\D/g, "");
  let local: string | undefined;

  if (digits.length === 11 && digits.startsWith("0")) {
    local = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("63")) {
    local = digits.slice(2);
  } else if (digits.length === 10) {
    local = digits;
  }

  if (!local || local.length !== 10) return phone;
  return `${countryCode} ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
};
