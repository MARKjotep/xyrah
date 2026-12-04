import { asArray } from "../transformers/as.util";
import { isString } from "../guards/is.util";

/**
 * Extracts a function name from a V8/Bun stack frame.
 * Handles `at fn (file:line:col)`, `at async fn (...)` and bare
 * `at file:line:col` frames.
 */
function getCaller(depth = 3): string {
  const stack = new Error().stack?.split("\n") ?? [];
  const line = stack[depth] ?? "";

  const named = /at\s+(?:async\s+)?([^\s(]+)\s*\(/.exec(line);
  if (named?.[1]) {
    return named[1].split(".").pop()?.trim() || "?";
  }

  const bare = /at\s+(?:async\s+)?(.+?):\d+:\d+\s*$/.exec(line);
  if (bare?.[1]) {
    return bare[1].split("/").pop() || "?";
  }

  return "?";
}

const timestamp = (): string => `@ ${new Date().toLocaleTimeString()}`;

/** Named logger returned by {@link log.logger}. */
export class Logger {
  constructor(private readonly name: string) {}

  /** Logs with a `[name.caller]` prefix. */
  log = (...args: any[]): void => {
    console.log(`[${this.name}.${getCaller(3)}]`, ...args);
  };

  info = (...args: any[]): void => {
    console.info(`[${this.name}.${getCaller(3)}]`, ...args);
  };

  warn = (...args: any[]): void => {
    console.warn(`[${this.name}.${getCaller(3)}]`, ...args);
  };

  error = (...args: any[]): void => {
    console.error(`[${this.name}.${getCaller(3)}]`, ...args);
  };

  /** Logs with a timestamp appended. */
  debug = (...args: any[]): void => {
    console.log(`[${this.name}.${getCaller(3)}]`, ...args, timestamp());
  };

  /** Assignment alias for `info`: `logger.i = value`. */
  set i(value: any) {
    this.info(...asArray(value));
  }
}

/**
 * Tiny console logger with caller-aware prefixes.
 *
 * ```ts
 * log.f = "plain message";          // console.log with caller name
 * log.i = "info";                   // console.info
 * log.e = new Error("boom");        // console.error
 * log.w = "careful";                // console.warn
 * log.d = "value";                  // console.log with timestamp
 * log.d;                            // logs just the timestamp
 *
 * const logger = log.logger("auth"); // [auth.caller] prefixed logger
 * logger.log("signed in");
 * ```
 */
export class log {
  static logger = (ctx: object | string): Logger => {
    return new Logger(isString(ctx) ? ctx : ctx.constructor.name);
  };

  static set f(value: any) {
    console.log(`[${getCaller()}]`, ...asArray(value));
  }

  static set i(value: any) {
    console.info(...asArray(value));
  }

  static set e(value: any) {
    console.error(...asArray(value));
  }

  static set w(value: any) {
    console.warn(...asArray(value));
  }

  static set d(value: any) {
    console.log(...asArray(value), timestamp());
  }

  static get d() {
    console.log(timestamp());
    return;
  }
}
