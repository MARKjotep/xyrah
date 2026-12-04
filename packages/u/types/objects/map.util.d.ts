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
export declare class Mapped<K = string, V = any> extends Map<K, V> {
    constructor(entries?: readonly (readonly [K, V])[] | Record<string, V> | null);
    /**
     * Merges the own enumerable entries of a plain object into this map.
     * Arrays, dates and class instances are ignored.
     */
    mergeObject(obj?: Record<string, any> | null): this;
    /**
     * Merges another `Map`/`Mapped` into this map.
     *
     * - nested `Mapped` values are merged recursively;
     * - arrays are concatenated;
     * - plain objects are deep-merged;
     * - everything else replaces the previous value.
     */
    mergeMap(sourceMap: Map<K, V>): this;
    /**
     * Shallowly merges properties of an object into the object stored at `key`.
     */
    assign<T extends Record<string, any>>(key: K, obj: T): this;
    /** Returns `true` when the key is absent. */
    lacks(key: K): boolean;
    /**
     * Returns the value for `key`, setting and returning `defaultValue` first when
     * the key is missing.
     */
    init(key: K, defaultValue: V): V;
    /**
     * Maps entries into a new `Mapped` using a transformation function.
     *
     * @example const doubled = map.mapValues((value) => value * 2);
     */
    mapValues<R>(fn: (value: V, key: K, map: this) => R): Mapped<K, R>;
    /**
     * Filters entries into a new `Mapped` using a predicate.
     *
     * @example const active = map.filter((value) => value.isActive);
     */
    filter(predicate: (value: V, key: K, map: this) => boolean): Mapped<K, V>;
    /**
     * Converts this map into a plain object. Nested `Mapped` values are converted
     * recursively and non-string keys are stringified.
     */
    toObject(): Record<string, V>;
    /** Serializes {@link toObject} with `JSON.stringify`. */
    toJson(): string;
    /**
     * Groups an array of objects by one of their properties.
     *
     * Named `fromGroup` so it cannot collide with the native `Map.groupBy`.
     *
     * @example const grouped = Mapped.fromGroup(users, "role");
     */
    static fromGroup<T extends Record<string, any>, K extends keyof T>(array: T[], key: K): Mapped<T[K], T[]>;
}
/**
 * Returns the nested `Mapped` stored at `key`, creating an empty one if needed.
 *
 * @example const child = keyInMap<Mapped<string, number>>("users", map);
 */
export declare const keyInMap: <T = Mapped>(key: string, map: Mapped<string, any>) => T;
/**
 * Returns the array stored at `key`, creating an empty one if needed.
 *
 * @example const list = keyInMapArray<User[]>("users", map);
 */
export declare const keyInMapArray: <T = unknown[]>(key: string, map: Mapped<string, any>) => T;
