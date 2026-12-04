import type { Class } from "../types/common.types";
export type DecoratorKind = "class" | "method" | "getter" | "setter" | "field" | "accessor";
/** Maps decorator kind names to their TypeScript decorator context types. */
export type DecoratorContextMap = {
    class: ClassDecoratorContext<any>;
    method: ClassMethodDecoratorContext<any, any>;
    getter: ClassGetterDecoratorContext<any, any>;
    setter: ClassSetterDecoratorContext<any, any>;
    field: ClassFieldDecoratorContext<any, any>;
    accessor: ClassAccessorDecoratorContext<any, any>;
};
/**
 * Decorator metadata helper built on `reflect-metadata`.
 *
 * Each decoration stores an array under a kind-scoped metadata key, so multiple
 * decorators on the same target accumulate instead of overwriting each other.
 *
 * Requires the polyfill:
 * ```ts
 * import "@xyrah/u/reflect/polyfill";
 * ```
 *
 * @example
 * const audited = Refl.decorate("audit", ["method"], () => true);
 *
 * class Service {
 *   // decorated with `audited`
 *   save() {}
 * }
 *
 * Refl.get.method("audit", Service); // [true]
 */
export declare class Refl<T = any> {
    private readonly key;
    private readonly target;
    private readonly propertyKey?;
    constructor(key: string | symbol, target: object, propertyKey?: string | symbol | undefined);
    private getReflect;
    private setReflect;
    /**
     * Convenience accessors for class- and member-level metadata.
     *
     * @example
     * Refl.get.class("audit", Service);
     * Refl.get.method("audit", Service);
     */
    static get get(): {
        class(key: string | symbol, target: Class | Function): any[];
        method(key: string | symbol, target: Class | Function): any[];
        getter(key: string | symbol, target: Class | Function): any[];
        setter(key: string | symbol, target: Class | Function): any[];
    };
    /** Returns the metadata array for this key, or `[]` when unset. */
    get(): T[];
    /** Replaces the metadata array. */
    set(value: T[]): this;
    /** Appends a value to the metadata array. */
    push(value: T): this;
    /** Prepends a value to the metadata array. */
    unshift(value: T): this;
    private static getContextKey;
    static decorate<K extends DecoratorKind, V>(key: string | symbol, allowedKinds: K[], valueFactory: (context: DecoratorContextMap[K]) => V): <TTarget, TCtx extends DecoratorContextMap[K]>(target: TTarget, context: TCtx) => TTarget | void;
    static decorate<V>(key: string | symbol, allowedKinds: "all", valueFactory: (context: DecoratorContextMap[DecoratorKind]) => V): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(target: TTarget, context: TCtx) => TTarget | void;
    /**
     * Restricts {@link decorate} to class decorators and type-checks that the
     * decorated class produces `TExpectedInstance`.
     */
    static decorateClass<TExpectedInstance, V>(key: string | symbol, valueFactory: (context: DecoratorContextMap["class"]) => V): <TTarget extends abstract new (...args: any[]) => TExpectedInstance>(target: TTarget, context: DecoratorContextMap["class"]) => TTarget | void;
    static decorateArray<K extends DecoratorKind, V>(key: string | symbol, allowedKinds: K[], values: any[]): <TTarget, TCtx extends DecoratorContextMap[K]>(target: TTarget, context: TCtx) => TTarget | void;
    static decorateArray<V>(key: string | symbol, allowedKinds: "all", values: any[]): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(target: TTarget, context: TCtx) => TTarget | void;
}
