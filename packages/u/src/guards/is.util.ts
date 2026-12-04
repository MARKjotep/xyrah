/*
-------------------------
Core primitive checks
-------------------------
*/

/** True for primitive booleans. */
export const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

/** True for primitive strings (including `""`). */
export const isString = (v: unknown): v is string => typeof v === "string";

/** True for numbers except `NaN`; `Infinity` counts as a number. */
export const isNumber = (v: unknown): v is number =>
  typeof v === "number" && !Number.isNaN(v);

/** True for primitive bigints. */
export const isBigInt = (v: unknown): v is bigint => typeof v === "bigint";

/** True for primitive symbols. */
export const isSymbol = (v: unknown): v is symbol => typeof v === "symbol";

/** True for callable values, including classes. */
export const isFunction = (v: unknown): v is (...args: any[]) => any =>
  typeof v === "function";

/**
 * True when a value parses as a finite number.
 * Strings are parsed with `parseFloat`, so `"12px"` is considered number-like.
 */
export const isNumberLike = (value: unknown): boolean => {
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return !Number.isNaN(n) && Number.isFinite(n);
};

/*
-------------------------
Array / binary
-------------------------
*/

/** True for arrays. */
export const isArray = <T = unknown>(v: unknown): v is T[] => Array.isArray(v);

/** True for arrays, typed as readonly. */
export const isReadonlyArray = <T = unknown>(v: unknown): v is readonly T[] =>
  Array.isArray(v);

/** True for a raw `ArrayBuffer` (not a view). */
export const isArrayBuffer = (v: unknown): v is ArrayBuffer =>
  typeof ArrayBuffer !== "undefined" && v instanceof ArrayBuffer;

/** True for any `ArrayBuffer` view (TypedArray or `DataView`). */
export const isArrayBufferView = (v: unknown): v is ArrayBufferView =>
  typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(v as any);

/** True specifically for `Uint8Array` values. */
export const isUint8Array = (v: unknown): v is Uint8Array =>
  typeof Uint8Array !== "undefined" && v instanceof Uint8Array;

/** True for byte-like values: `Uint8Array`, `ArrayBuffer` or string. */
export const isBinaryLike = (
  v: unknown,
): v is Uint8Array | ArrayBuffer | string =>
  isUint8Array(v) || isArrayBuffer(v) || typeof v === "string";

/*
-------------------------
Object / plain object
-------------------------
*/

/** Broad object check: true for arrays, dates, maps, class instances, etc. */
export const isObject = (v: unknown): v is object =>
  isNotNull(v) && typeof v === "object";

/**
 * True for a plain object: an object whose prototype is `Object.prototype` or
 * `null`. Arrays, class instances, dates, maps and sets return `false`.
 */
export const isPlainObject = (v: unknown): v is Record<PropertyKey, unknown> =>
  isNotNull(v) &&
  isObject(v) &&
  (Object.getPrototypeOf(v) === Object.prototype ||
    Object.getPrototypeOf(v) === null);

/** True for a plain object with at least one own enumerable key. */
export const isNonEmptyObject = (
  v: unknown,
): v is Record<PropertyKey, unknown> =>
  isPlainObject(v) && Object.keys(v).length > 0;

/** True for a plain object, typed as a record. */
export const isRecord = <K extends PropertyKey = string, V = unknown>(
  v: unknown,
): v is Record<K, V> => isPlainObject(v);

/** True for values implementing `Symbol.iterator`. */
export const isIterable = <T = unknown>(v: unknown): v is Iterable<T> =>
  v != null && typeof (v as any)[Symbol.iterator] === "function";

/** True for values implementing `Symbol.asyncIterator`. */
export const isAsyncIterable = <T = unknown>(
  v: unknown,
): v is AsyncIterable<T> =>
  v != null && typeof (v as any)[Symbol.asyncIterator] === "function";

export const isMap = <K = unknown, V = unknown>(v: unknown): v is Map<K, V> =>
  v instanceof Map;

export const isSet = <T = unknown>(v: unknown): v is Set<T> => v instanceof Set;

export const isWeakMap = (v: unknown): v is WeakMap<object, unknown> =>
  v instanceof WeakMap;

export const isWeakSet = (v: unknown): v is WeakSet<object> =>
  v instanceof WeakSet;

/** True for objects and functions (anything that can hold properties). */
export const isObjectLike = (v: unknown): v is object =>
  v !== null && (typeof v === "object" || typeof v === "function");

/** True for non-null objects, excluding functions. */
export const isNonFunctionObject = (v: unknown): v is object =>
  v !== null && typeof v === "object";

/*
-------------------------
Null / defined / undefined
-------------------------
*/

export const isNull = (v: unknown): v is null => v === null;

export const isUndefined = (v: unknown): v is undefined => v === undefined;

export const isDefined = <T>(v: T): v is Exclude<T, undefined> =>
  !isUndefined(v);

/** True for `null` or `undefined`. */
export const isNullish = (v: unknown): v is null | undefined => v == null;

export const isNotNull = <T>(v: T): v is Exclude<T, null> => v !== null;

/** True when a value is neither `null` nor `undefined`. */
export const isNotNullish = <T>(v: T): v is Exclude<T, null | undefined> =>
  v != null;

/*
-------------------------
String checks
-------------------------
*/

export const isEmptyString = (v: unknown): v is "" =>
  typeof v === "string" && v.length === 0;

export const isNonEmptyString = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0;

/** True for non-empty strings containing only whitespace. */
export const isWhitespace = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.trim().length === 0;

/*
-------------------------
Number-ish checks
-------------------------
*/

export const isInteger = (v: unknown): v is number =>
  isNumber(v) && Number.isInteger(v);

export const isFiniteNumber = (v: unknown): v is number =>
  isNumber(v) && Number.isFinite(v);

export const isPositiveNumber = (v: unknown): v is number =>
  isNumber(v) && Number.isFinite(v) && v > 0;

export const isNonNegativeNumber = (v: unknown): v is number =>
  isNumber(v) && Number.isFinite(v) && v >= 0;

/*
-------------------------
Common built-ins
-------------------------
*/

/** True for valid `Date` instances (invalid dates return `false`). */
export const isDate = (v: unknown): v is Date =>
  v instanceof Date && !Number.isNaN(v.getTime());

export const isRegExp = (v: unknown): v is RegExp => v instanceof RegExp;

export const isError = (v: unknown): v is Error => v instanceof Error;

/** True for promise-like thenables. */
export const isPromise = <T = unknown>(v: unknown): v is Promise<T> =>
  !!v && typeof (v as any).then === "function";

/*
-------------------------
Structural / collection checks
-------------------------
*/

/**
 * True when a value is "empty": `null`/`undefined`, `""`, `[]`, an empty
 * `Map`/`Set`, or a plain object with no own keys. Numbers and booleans are
 * never considered empty.
 */
export const isEmpty = (v: unknown): boolean =>
  v == null ||
  (typeof v === "string" && v.length === 0) ||
  (Array.isArray(v) && v.length === 0) ||
  ((v instanceof Map || v instanceof Set) && v.size === 0) ||
  (isPlainObject(v) && Object.keys(v).length === 0);

export const isPrimitive = (
  v: unknown,
): v is string | number | boolean | bigint | symbol | null | undefined =>
  v === null || (typeof v !== "object" && typeof v !== "function");

/*
-------------------------
Module-like values
-------------------------
*/

export type ModuleLike = {
  [Symbol.toStringTag]: "Module";
  default?: unknown;
  [key: string]: unknown;
};

export const isModule = (value: unknown): value is ModuleLike =>
  isNotNull(value) &&
  isObject(value) &&
  (value as { [Symbol.toStringTag]?: unknown })[Symbol.toStringTag] ===
    "Module";

/*
-------------------------
Environment checks
-------------------------
*/

/** Evaluated once at module load: true when `window` exists. */
export const IS_BROWSER: boolean = typeof window !== "undefined";
/** Evaluated once at module load: true when `window` does not exist. */
export const IS_NOT_BROWSER: boolean = typeof window === "undefined";

/*
-------------------------
Async and class/function checks
-------------------------
*/

/** Function shape of an `async function`. */
export type AsyncFunction = (...args: any[]) => Promise<unknown>;

export const isAsyncFunction = (fn: unknown): fn is AsyncFunction =>
  isFunction(fn) &&
  isNotNull(fn.constructor) &&
  fn.constructor.name === "AsyncFunction";

/** Heuristic check for native `class` syntax (transpiled classes may fail). */
export const isClass = (value: unknown): value is Function =>
  typeof value === "function" &&
  /^class\s/.test(Function.prototype.toString.call(value));

/** Typed wrapper around `value instanceof ctor`. */
export const isInstanceOf = <T>(
  value: unknown,
  ctor: new (...args: any[]) => T,
): value is T => value instanceof ctor;

/** True when `testClass` inherits from `baseClass`. */
export const isSubclassOf = (
  baseClass: Function,
  testClass: Function,
): boolean =>
  typeof baseClass === "function" &&
  typeof testClass === "function" &&
  baseClass.prototype.isPrototypeOf(testClass.prototype);
