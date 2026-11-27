/**
 * Alias for JSON.stringify. Safely converts an object into a JSON string.
 */
export const ngify = (str: object): string => {
  return JSON.stringify(str);
};

/**
 * Safely parses a JSON string into its Javascript object representation.
 * Returns null instead of throwing on invalid JSON inputs.
 */
export const sparse = <T = any>(str: string): T | null => {
  if (!str || typeof str !== "string") return null;
  try {
    return JSON.parse(str) as T;
  } catch {
    return null;
  }
};
