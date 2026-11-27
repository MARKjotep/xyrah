// %%
import { log } from "../log/log.util";
import type { Class } from "@/types/common.types";

export type DecoratorKind =
  "class" | "method" | "getter" | "setter" | "field" | "accessor";

// Map string kinds to actual TypeScript decorator context types
export type DecoratorContextMap = {
  class: ClassDecoratorContext<any>;
  method: ClassMethodDecoratorContext<any, any>;
  getter: ClassGetterDecoratorContext<any, any>;
  setter: ClassSetterDecoratorContext<any, any>;
  field: ClassFieldDecoratorContext<any, any>;
  accessor: ClassAccessorDecoratorContext<any, any>;
};

// ---  ---------------------------------------------------------------

export class Refl<T = any> {
  constructor(
    private readonly key: string | symbol,
    private readonly target: object,
    private readonly propertyKey?: string | symbol,
  ) {}

  private getReflect<R>(): R | undefined {
    return this.propertyKey !== undefined
      ? Reflect.getMetadata(this.key, this.target, this.propertyKey)
      : Reflect.getMetadata(this.key, this.target);
  }

  private setReflect(value: any): void {
    if (this.propertyKey !== undefined) {
      Reflect.defineMetadata(this.key, value, this.target, this.propertyKey);
    } else {
      Reflect.defineMetadata(this.key, value, this.target);
    }
  }

  static get get() {
    //
    const getter = (kt: string, key: string, _c: Class | Function) => {
      return new this(`${key}:${kt}`, _c).get();
    };
    return {
      class(key: string, _c: Class | Function) {
        return getter("class", key, _c);
      },
      method(key: string, _c: Class | Function) {
        return getter("method", key, _c);
      },
    };
  }

  public get(): T[] {
    const existing = this.getReflect<T[]>();
    return Array.isArray(existing) ? existing : [];
  }

  public set(value: T[]): this {
    this.setReflect(value);
    return this;
  }

  public push(value: T): this {
    const current = this.get();
    current.push(value);
    return this.set(current);
  }

  public unshift(value: T): this {
    const current = this.get();
    current.unshift(value);
    return this.set(current);
  }

  private static getContextKey(
    key: string | symbol,
    kind: string,
  ): string | symbol {
    return typeof key === "symbol"
      ? Symbol.for(`${key.description}:${kind}`)
      : `${key}:${kind}`;
  }

  // Overload 1: Array of specific kinds
  public static decorate<K extends DecoratorKind, V>(
    key: string | symbol,
    allowedKinds: K[],
    valueFactory: (context: DecoratorContextMap[K]) => V,
  ): <TTarget, TCtx extends DecoratorContextMap[K]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Overload 2: "all" kinds
  public static decorate<V>(
    key: string | symbol,
    allowedKinds: "all",
    valueFactory: (context: DecoratorContextMap[DecoratorKind]) => V,
  ): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Implementation
  public static decorate(
    key: string | symbol,
    allowedKinds: DecoratorKind[] | "all",
    valueFactory: (context: any) => any,
  ) {
    return function (target: any, context: any) {
      if (!context) {
        return valueFactory;
      }

      const kind = (context.kind ?? "class") as DecoratorKind;

      // Runtime fallback in case JS usage bypasses TS compiler
      if (allowedKinds !== "all" && !allowedKinds.includes(kind)) {
        throw new Error(
          `Invalid decorator usage. Expected ${allowedKinds.join(
            " or ",
          )}, but applied to a ${kind}.`,
        );
      }

      const metadataKey = Refl.getContextKey(key, kind);
      const value = valueFactory(context);

      if (
        kind === "class" ||
        kind === "method" ||
        kind === "getter" ||
        kind === "setter"
      ) {
        new Refl(metadataKey, target).push(value);
      } else {
        context.addInitializer(function (this: any) {
          new Refl(metadataKey, this, context.name).push(value);
        });
      }

      return target;
    };
  }

  /**
   * Decorates a specific class. If applied to a class that does not
   * extend/implement TExpectedInstance, VSCode will throw a TS error.
   */
  public static decorateClass<TExpectedInstance, V>(
    key: string | symbol,
    valueFactory: (context: DecoratorContextMap["class"]) => V,
  ): <TTarget extends abstract new (...args: any[]) => TExpectedInstance>(
    target: TTarget,
    context: DecoratorContextMap["class"],
  ) => TTarget | void {
    // We cast to 'any' here to bypass TS return type mismatch,
    // relying entirely on your existing runtime implementation.
    return this.decorate(key, ["class"], valueFactory as any) as any;
  }

  public static decorateArray<K extends DecoratorKind, V>(
    key: string | symbol,
    allowedKinds: K[],
    values: any[],
  ): <TTarget, TCtx extends DecoratorContextMap[K]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Overload 2: "all" kinds
  public static decorateArray<V>(
    key: string | symbol,
    allowedKinds: "all",
    values: any[],
  ): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Implementation
  public static decorateArray(
    key: string | symbol,
    allowedKinds: DecoratorKind[] | "all",
    values: any[],
  ) {
    return function (target: any, context: any) {
      //
      if (!values.length) return target;

      const kind = (context.kind ?? "class") as DecoratorKind;

      // Runtime fallback in case JS usage bypasses TS compiler
      if (allowedKinds !== "all" && !allowedKinds.includes(kind as any)) {
        throw new Error(
          `Invalid decorator usage. Expected ${allowedKinds.join(
            " or ",
          )}, but applied to a ${kind}.`,
        );
      }

      const metadataKey = Refl.getContextKey(key, kind);

      if (
        kind === "class" ||
        kind === "method" ||
        kind === "getter" ||
        kind === "setter"
      ) {
        for (const _vl of values) {
          new Refl(metadataKey, target).push(_vl);
        }
      } else {
        context.addInitializer(function (this: any) {
          for (const _vl of values) {
            new Refl(metadataKey, this, context.name).push(_vl);
          }
        });
      }

      return target;
    };
  }
}
