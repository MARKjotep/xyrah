/** True for primitive booleans. */
export declare const isBoolean: (v: unknown) => v is boolean;
/** True for primitive strings (including `""`). */
export declare const isString: (v: unknown) => v is string;
/** True for numbers except `NaN`; `Infinity` counts as a number. */
export declare const isNumber: (v: unknown) => v is number;
/** True for primitive bigints. */
export declare const isBigInt: (v: unknown) => v is bigint;
/** True for primitive symbols. */
export declare const isSymbol: (v: unknown) => v is symbol;
/** True for callable values, including classes. */
export declare const isFunction: (v: unknown) => v is (...args: any[]) => any;
/**
 * True when a value parses as a finite number.
 * Strings are parsed with `parseFloat`, so `"12px"` is considered number-like.
 */
export declare const isNumberLike: (value: unknown) => boolean;
/** True for arrays. */
export declare const isArray: <T = unknown>(v: unknown) => v is T[];
/** True for arrays, typed as readonly. */
export declare const isReadonlyArray: <T = unknown>(v: unknown) => v is readonly T[];
/** True for a raw `ArrayBuffer` (not a view). */
export declare const isArrayBuffer: (v: unknown) => v is ArrayBuffer;
/** True for any `ArrayBuffer` view (TypedArray or `DataView`). */
export declare const isArrayBufferView: (v: unknown) => v is ArrayBufferView;
/** True specifically for `Uint8Array` values. */
export declare const isUint8Array: (v: unknown) => v is Uint8Array;
/** True for byte-like values: `Uint8Array`, `ArrayBuffer` or string. */
export declare const isBinaryLike: (v: unknown) => v is Uint8Array | ArrayBuffer | string;
/** Broad object check: true for arrays, dates, maps, class instances, etc. */
export declare const isObject: (v: unknown) => v is object;
/**
 * True for a plain object: an object whose prototype is `Object.prototype` or
 * `null`. Arrays, class instances, dates, maps and sets return `false`.
 */
export declare const isPlainObject: (v: unknown) => v is Record<PropertyKey, unknown>;
/** True for a plain object with at least one own enumerable key. */
export declare const isNonEmptyObject: (v: unknown) => v is Record<PropertyKey, unknown>;
/** True for a plain object, typed as a record. */
export declare const isRecord: <K extends PropertyKey = string, V = unknown>(v: unknown) => v is Record<K, V>;
/** True for values implementing `Symbol.iterator`. */
export declare const isIterable: <T = unknown>(v: unknown) => v is Iterable<T>;
/** True for values implementing `Symbol.asyncIterator`. */
export declare const isAsyncIterable: <T = unknown>(v: unknown) => v is AsyncIterable<T>;
export declare const isMap: <K = unknown, V = unknown>(v: unknown) => v is Map<K, V>;
export declare const isSet: <T = unknown>(v: unknown) => v is Set<T>;
export declare const isWeakMap: (v: unknown) => v is WeakMap<object, unknown>;
export declare const isWeakSet: (v: unknown) => v is WeakSet<object>;
/** True for objects and functions (anything that can hold properties). */
export declare const isObjectLike: (v: unknown) => v is object;
/** True for non-null objects, excluding functions. */
export declare const isNonFunctionObject: (v: unknown) => v is object;
export declare const isNull: (v: unknown) => v is null;
export declare const isUndefined: (v: unknown) => v is undefined;
export declare const isDefined: <T>(v: T) => v is Exclude<T, undefined>;
/** True for `null` or `undefined`. */
export declare const isNullish: (v: unknown) => v is null | undefined;
export declare const isNotNull: <T>(v: T) => v is Exclude<T, null>;
/** True when a value is neither `null` nor `undefined`. */
export declare const isNotNullish: <T>(v: T) => v is Exclude<T, null | undefined>;
export declare const isEmptyString: (v: unknown) => v is "";
export declare const isNonEmptyString: (v: unknown) => v is string;
/** True for non-empty strings containing only whitespace. */
export declare const isWhitespace: (v: unknown) => v is string;
export declare const isInteger: (v: unknown) => v is number;
export declare const isFiniteNumber: (v: unknown) => v is number;
export declare const isPositiveNumber: (v: unknown) => v is number;
export declare const isNonNegativeNumber: (v: unknown) => v is number;
/** True for valid `Date` instances (invalid dates return `false`). */
export declare const isDate: (v: unknown) => v is Date;
export declare const isRegExp: (v: unknown) => v is RegExp;
export declare const isError: (v: unknown) => v is Error;
/** True for promise-like thenables. */
export declare const isPromise: <T = unknown>(v: unknown) => v is Promise<T>;
/**
 * True when a value is "empty": `null`/`undefined`, `""`, `[]`, an empty
 * `Map`/`Set`, or a plain object with no own keys. Numbers and booleans are
 * never considered empty.
 */
export declare const isEmpty: (v: unknown) => boolean;
export declare const isPrimitive: (v: unknown) => v is string | number | boolean | bigint | symbol | null | undefined;
export type ModuleLike = {
    [Symbol.toStringTag]: "Module";
    default?: unknown;
    [key: string]: unknown;
};
export declare const isModule: (value: unknown) => value is ModuleLike;
/** Evaluated once at module load: true when `window` exists. */
export declare const IS_BROWSER: boolean;
/** Evaluated once at module load: true when `window` does not exist. */
export declare const IS_NOT_BROWSER: boolean;
/** Function shape of an `async function`. */
export type AsyncFunction = (...args: any[]) => Promise<unknown>;
export declare const isAsyncFunction: (fn: unknown) => fn is AsyncFunction;
/** Heuristic check for native `class` syntax (transpiled classes may fail). */
export declare const isClass: (value: unknown) => value is Function;
/** Typed wrapper around `value instanceof ctor`. */
export declare const isInstanceOf: <T>(value: unknown, ctor: new (...args: any[]) => T) => value is T;
/** True when `testClass` inherits from `baseClass`. */
export declare const isSubclassOf: (baseClass: Function, testClass: Function) => boolean;
