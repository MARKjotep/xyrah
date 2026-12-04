/** Named logger returned by {@link log.logger}. */
export declare class Logger {
    private readonly name;
    constructor(name: string);
    /** Logs with a `[name.caller]` prefix. */
    log: (...args: any[]) => void;
    info: (...args: any[]) => void;
    warn: (...args: any[]) => void;
    error: (...args: any[]) => void;
    /** Logs with a timestamp appended. */
    debug: (...args: any[]) => void;
    /** Assignment alias for `info`: `logger.i = value`. */
    set i(value: any);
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
export declare class log {
    static logger: (ctx: object | string) => Logger;
    static set f(value: any);
    static set i(value: any);
    static set e(value: any);
    static set w(value: any);
    static set d(value: any);
    static get d(): any;
}
