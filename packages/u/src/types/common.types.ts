export type Class<T = any> = { new (...args: any[]): T };

export type maybePromise<T> = Promise<T> | T;

export type Partially<T> = {
  [K in keyof T]: T[K] | undefined;
};

// export type StaticOnly<T> = Omit<
//   T,
//   "prototype" | "length" | "name" | "apply" | "call" | "bind"
// >;

export type StaticOnly<T> = Omit<Pick<T, keyof T>, "prototype">;

/**
 * Filters out any keys that point to a function/method.
 */
export type PropertyOnly<T> = {
  [K in keyof T as T[K] extends Function ? never : K]: T[K];
};
