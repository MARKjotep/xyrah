import { isArray, isPlainObject } from "../guards/is.util";

/** Recursively merges plain objects; arrays and non-plain values are replaced. */
const mergePlainObjects = <T extends Record<string, any>>(
  target: Record<string, any>,
  source: Record<string, any>,
): T => {
  const output: Record<string, any> = { ...target };

  for (const [key, sourceValue] of Object.entries(source)) {
    const targetValue = output[key];

    if (isPlainObject(sourceValue) && isPlainObject(targetValue)) {
      output[key] = mergePlainObjects(targetValue, sourceValue);
    } else if (Array.isArray(sourceValue) && Array.isArray(targetValue)) {
      output[key] = [...targetValue, ...sourceValue];
    } else {
      output[key] = sourceValue;
    }
  }

  return output as T;
};

/**
 * Enhanced `Map` with deep merging, transformation, filtering and safe helpers.
 *
 * @template K - Key type (default: `string`)
 * @template V - Value type (default: `any`)
 *
 * @example
 * const map = new Mapped({ theme: "dark" });
 * map.assign("theme", { contrast: "high" });
 */
export class Mapped<K = string, V = any> extends Map<K, V> {
  constructor(
    entries?: readonly (readonly [K, V])[] | Record<string, V> | null,
  ) {
    if (entries && !Array.isArray(entries) && typeof entries === "object") {
      super();
      this.mergeObject(entries as Record<string, V>);
    } else {
      super(entries as readonly (readonly [K, V])[] | undefined);
    }
  }

  /**
   * Merges the own enumerable entries of a plain object into this map.
   * Arrays, dates and class instances are ignored.
   */
  mergeObject(obj?: Record<string, any> | null): this {
    if (isPlainObject(obj)) {
      for (const [key, value] of Object.entries(obj)) {
        this.set(key as unknown as K, value as V);
      }
    }
    return this;
  }

  /**
   * Merges another `Map`/`Mapped` into this map.
   *
   * - nested `Mapped` values are merged recursively;
   * - arrays are concatenated;
   * - plain objects are deep-merged;
   * - everything else replaces the previous value.
   */
  mergeMap(sourceMap: Map<K, V>): this {
    if (!(sourceMap instanceof Map)) return this;

    sourceMap.forEach((value, key) => {
      const existing = this.get(key);

      if (value instanceof Mapped) {
        if (existing instanceof Mapped) {
          existing.mergeMap(value);
        } else {
          this.set(key, value);
        }
      } else if (isArray(value)) {
        const targetArray = isArray(existing) ? existing : [];
        this.set(key, [...targetArray, ...value] as unknown as V);
      } else if (isPlainObject(value)) {
        const merged = isPlainObject(existing)
          ? mergePlainObjects(existing, value)
          : value;
        this.set(key, merged as unknown as V);
      } else {
        this.set(key, value);
      }
    });

    return this;
  }

  /**
   * Shallowly merges properties of an object into the object stored at `key`.
   */
  assign<T extends Record<string, any>>(key: K, obj: T): this {
    const current = this.get(key);
    const target = isPlainObject(current) ? current : {};
    this.set(key, { ...target, ...obj } as unknown as V);
    return this;
  }

  /** Returns `true` when the key is absent. */
  lacks(key: K): boolean {
    return !this.has(key);
  }

  /**
   * Returns the value for `key`, setting and returning `defaultValue` first when
   * the key is missing.
   */
  init(key: K, defaultValue: V): V {
    if (this.has(key)) {
      return this.get(key) as V;
    }
    this.set(key, defaultValue);
    return defaultValue;
  }

  /**
   * Maps entries into a new `Mapped` using a transformation function.
   *
   * @example const doubled = map.mapValues((value) => value * 2);
   */
  mapValues<R>(fn: (value: V, key: K, map: this) => R): Mapped<K, R> {
    const result = new Mapped<K, R>();
    this.forEach((value, key) => {
      result.set(key, fn(value, key, this));
    });
    return result;
  }

  /**
   * Filters entries into a new `Mapped` using a predicate.
   *
   * @example const active = map.filter((value) => value.isActive);
   */
  filter(predicate: (value: V, key: K, map: this) => boolean): Mapped<K, V> {
    const result = new Mapped<K, V>();
    this.forEach((value, key) => {
      if (predicate(value, key, this)) {
        result.set(key, value);
      }
    });
    return result;
  }

  /**
   * Converts this map into a plain object. Nested `Mapped` values are converted
   * recursively and non-string keys are stringified.
   */
  toObject(): Record<string, V> {
    const obj: Record<string, V> = {};
    this.forEach((value, key) => {
      const keyString = String(key);
      obj[keyString] =
        value instanceof Mapped
          ? (value.toObject() as unknown as V)
          : value;
    });
    return obj;
  }

  /** Serializes {@link toObject} with `JSON.stringify`. */
  toJson(): string {
    return JSON.stringify(this.toObject());
  }

  /**
   * Groups an array of objects by one of their properties.
   *
   * Named `fromGroup` so it cannot collide with the native `Map.groupBy`.
   *
   * @example const grouped = Mapped.fromGroup(users, "role");
   */
  static fromGroup<T extends Record<string, any>, K extends keyof T>(
    array: T[],
    key: K,
  ): Mapped<T[K], T[]> {
    const map = new Mapped<T[K], T[]>();
    if (!Array.isArray(array)) return map;

    for (const item of array) {
      map.init(item[key], []).push(item);
    }

    return map;
  }
}

/**
 * Returns the nested `Mapped` stored at `key`, creating an empty one if needed.
 *
 * @example const child = keyInMap<Mapped<string, number>>("users", map);
 */
export const keyInMap = <T = Mapped>(key: string, map: Mapped<string, any>): T => {
  if (!map.has(key)) map.set(key, new Mapped());
  return map.get(key) as unknown as T;
};

/**
 * Returns the array stored at `key`, creating an empty one if needed.
 *
 * @example const list = keyInMapArray<User[]>("users", map);
 */
export const keyInMapArray = <T = unknown[]>(
  key: string,
  map: Mapped<string, any>,
): T => {
  if (!map.has(key)) map.set(key, []);
  return map.get(key) as unknown as T;
};
