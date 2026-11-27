/**
 * Alias for JSON.stringify. Safely converts an object into a JSON string.
 */
export declare const ngify: (str: object) => string;
/**
 * Safely parses a JSON string into its Javascript object representation.
 * Returns null instead of throwing on invalid JSON inputs.
 */
export declare const sparse: <T = any>(str: string) => T | null;
