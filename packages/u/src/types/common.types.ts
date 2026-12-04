/**
 * Constructor type for classes with a public constructor.
 *
 * @example const ctor: Class<Date> = Date;
 */
export type Class<T = any> = { new (...args: any[]): T };

/** A value that may or may not be wrapped in a promise. */
export type MaybePromise<T> = Promise<T> | T;

/** @deprecated Prefer {@link MaybePromise} (PascalCase). */
export type maybePromise<T> = MaybePromise<T>;

/**
 * Keeps every key required but allows each value to be `undefined`.
 * Use `Partial<T>` when keys themselves should be optional.
 */
export type Partially<T> = {
  [K in keyof T]: T[K] | undefined;
};

/** Removes the `prototype` member from a constructor/function type. */
export type StaticOnly<T> = Omit<T, "prototype">;

/** Filters out keys whose value is a function. */
export type PropertyOnly<T> = {
  [K in keyof T as T[K] extends Function ? never : K]: T[K];
};

/** Allows `null` in addition to a type's own values. */
export type Nullable<T> = T | null;

/**
 * Recursively marks every property as optional. Arrays keep their shape.
 *
 * @example type Patch = DeepPartial<User>;
 */
export type DeepPartial<T> = T extends (infer U)[]
  ? DeepPartial<U>[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;
