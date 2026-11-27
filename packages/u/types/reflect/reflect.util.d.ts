import type { Class } from "@/types/common.types";
export type DecoratorKind = "class" | "method" | "getter" | "setter" | "field" | "accessor";
export type DecoratorContextMap = {
    class: ClassDecoratorContext<any>;
    method: ClassMethodDecoratorContext<any, any>;
    getter: ClassGetterDecoratorContext<any, any>;
    setter: ClassSetterDecoratorContext<any, any>;
    field: ClassFieldDecoratorContext<any, any>;
    accessor: ClassAccessorDecoratorContext<any, any>;
};
export declare class Refl<T = any> {
    private readonly key;
    private readonly target;
    private readonly propertyKey?;
    constructor(key: string | symbol, target: object, propertyKey?: string | symbol | undefined);
    private getReflect;
    private setReflect;
    static get get(): {
        class(key: string, _c: Class | Function): any[];
        method(key: string, _c: Class | Function): any[];
    };
    get(): T[];
    set(value: T[]): this;
    push(value: T): this;
    unshift(value: T): this;
    private static getContextKey;
    static decorate<K extends DecoratorKind, V>(key: string | symbol, allowedKinds: K[], valueFactory: (context: DecoratorContextMap[K]) => V): <TTarget, TCtx extends DecoratorContextMap[K]>(target: TTarget, context: TCtx) => TTarget | void;
    static decorate<V>(key: string | symbol, allowedKinds: "all", valueFactory: (context: DecoratorContextMap[DecoratorKind]) => V): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(target: TTarget, context: TCtx) => TTarget | void;
    /**
     * Decorates a specific class. If applied to a class that does not
     * extend/implement TExpectedInstance, VSCode will throw a TS error.
     */
    static decorateClass<TExpectedInstance, V>(key: string | symbol, valueFactory: (context: DecoratorContextMap["class"]) => V): <TTarget extends abstract new (...args: any[]) => TExpectedInstance>(target: TTarget, context: DecoratorContextMap["class"]) => TTarget | void;
    static decorateArray<K extends DecoratorKind, V>(key: string | symbol, allowedKinds: K[], values: any[]): <TTarget, TCtx extends DecoratorContextMap[K]>(target: TTarget, context: TCtx) => TTarget | void;
    static decorateArray<V>(key: string | symbol, allowedKinds: "all", values: any[]): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(target: TTarget, context: TCtx) => TTarget | void;
}
