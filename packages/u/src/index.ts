/**
 * `@xyrah/u` — small, dependency-light utilities for the XYRAH stack.
 *
 * Everything is re-exported from this entry point. The one exception is the
 * Reflect-metadata polyfill, which is opt-in so the main entry never mutates
 * global state:
 *
 * ```ts
 * import "@xyrah/u/reflect/polyfill";
 * ```
 */
export * from "./async";
export * from "./crypto";
export * from "./date";
export * from "./formatters";
export * from "./guards";
export * from "./http";
export * from "./log";
export * from "./math";
export * from "./objects";
export * from "./reflect";
export * from "./transformers";
export * from "./types";
