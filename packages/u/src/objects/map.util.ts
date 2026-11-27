import { isArray, isObject } from "../guards/is.util";

/**
 * Enhanced Map data structure offering deep merging, transformation,
 * filtering, and safe path access.
 *
 * @template K - Key type (default: string)
 * @template V - Value type (default: any)
 */
export class Mapped<K = string, V = any> extends Map<K, V> {
  constructor(
    entries?: readonly (readonly [K, V])[] | Record<string, V> | null,
  ) {
    if (entries && !Array.isArray(entries) && typeof entries === "object") {
      super();
      this.mergeObject(entries as Record<string, V>);
    } else {
      super(entries as readonly (readonly [K, V])[]);
    }
  }

  /**
   * Merges a key-value Record object into this map.
   */
  mergeObject(obj?: Record<string, any> | null): this {
    if (obj && isObject(obj)) {
      Object.entries(obj).forEach(([k, v]) => {
        this.set(k as unknown as K, v);
      });
    }
    return this;
  }

  /**
   * Merges another Map or Mapper instance into this map.
   */
  mergeMap(sourceMap: Map<K, V>): this {
    if (!(sourceMap instanceof Map)) return this;

    sourceMap.forEach((v, k) => {
      const existing = this.get(k);

      if (v instanceof Mapped) {
        if (existing instanceof Mapped) {
          existing.mergeMap(v);
        } else {
          this.set(k, v);
        }
      } else if (isArray(v)) {
        const targetArr = isArray(existing) ? existing : [];
        this.set(k, [...targetArr, ...v] as unknown as V);
      } else if (isObject(v)) {
        this.assign(k, v);
      } else {
        this.set(k, v);
      }
    });

    return this;
  }

  /**
   * Merges properties of an object directly into a target key's stored object.
   */
  assign<T extends Record<string, any>>(key: K, obj: T): this {
    const current = this.get(key);
    const targetObj = isObject(current) ? current : {};
    this.set(key, { ...targetObj, ...obj } as unknown as V);
    return this;
  }

  /**
   * Returns true if the specified key is missing from the map.
   */
  lacks(key: K): boolean {
    return !this.has(key);
  }

  /**
   * Retrieves a key's value if present; otherwise sets and returns the default fallback value.
   */
  init(key: K, defaultValue: V): V {
    if (this.has(key)) {
      return this.get(key)!;
    }
    this.set(key, defaultValue);
    return defaultValue;
  }

  // --- NEW UTILITIES ---

  /**
   * Maps entries into a new Mapper instance using a transformation function.
   * @example const doubled = map.mapValues((val) => val * 2);
   */
  mapValues<R>(fn: (value: V, key: K, map: this) => R): Mapped<K, R> {
    const result = new Mapped<K, R>();
    this.forEach((v, k) => {
      result.set(k, fn(v, k, this));
    });
    return result;
  }

  /**
   * Filters entries into a new Mapper instance based on a predicate function.
   * @example const active = map.filter((val) => val.isActive);
   */
  filter(predicate: (value: V, key: K, map: this) => boolean): Mapped<K, V> {
    const result = new Mapped<K, V>();
    this.forEach((v, k) => {
      if (predicate(v, k, this)) {
        result.set(k, v);
      }
    });
    return result;
  }

  /**
   * Converts the Mapper instance into a plain JavaScript Object.
   * @example const obj = map.toObject();
   */
  toObject(): Record<string, V> {
    const obj: Record<string, V> = {};
    this.forEach((v, k) => {
      const keyStr = String(k);
      if (v instanceof Mapped) {
        obj[keyStr] = v.toObject() as any;
      } else {
        obj[keyStr] = v;
      }
    });
    return obj;
  }

  /**
   * Converts the Mapper to a JSON string representation.
   */
  toJson(): string {
    return JSON.stringify(this.toObject());
  }

  /**
   * Static helper: Constructs a Mapper from an array of objects grouped by a target property.
   * Named `fromGroup` to avoid static interface collision with native `Map.groupBy`.
   * @example const grouped = Mapper.fromGroup(users, "role");
   */
  static fromGroup<T extends Record<string, any>, K extends keyof T>(
    array: T[],
    key: K,
  ): Mapped<T[K], T[]> {
    const mapper = new Mapped<T[K], T[]>();
    if (!Array.isArray(array)) return mapper;

    array.forEach((item) => {
      const groupKey = item[key];
      const list = mapper.init(groupKey, []);
      list.push(item);
    });

    return mapper;
  }
}

export const keyInMap = <T>(key: string, map: Mapped<string, any>) => {
  if (!map.has(key)) map.set(key, new Mapped());
  return map.get(key)! as T;
};

export const keyInMapArray = <T>(key: string, map: Mapped<string, any>) => {
  if (!map.has(key)) map.set(key, []);
  return map.get(key)! as T;
};
