import type { Class } from "../types/common.types";

export type DecoratorKind =
  | "class"
  | "method"
  | "getter"
  | "setter"
  | "field"
  | "accessor";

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
 * Throws a helpful error when the `Reflect` metadata polyfill was not loaded.
 * `@xyrah/u/reflect` deliberately does not import the polyfill itself.
 */
const assertReflectMetadata = (): void => {
  if (typeof Reflect.getMetadata !== "function") {
    throw new Error(
      'Reflect metadata is not available. Import "@xyrah/u/reflect/polyfill" before using Refl.',
    );
  }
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
export class Refl<T = any> {
  constructor(
    private readonly key: string | symbol,
    private readonly target: object,
    private readonly propertyKey?: string | symbol,
  ) {}

  private getReflect<R>(): R | undefined {
    assertReflectMetadata();
    return this.propertyKey !== undefined
      ? Reflect.getMetadata(this.key, this.target, this.propertyKey)
      : Reflect.getMetadata(this.key, this.target);
  }

  private setReflect(value: unknown): void {
    assertReflectMetadata();
    if (this.propertyKey !== undefined) {
      Reflect.defineMetadata(this.key, value, this.target, this.propertyKey);
    } else {
      Reflect.defineMetadata(this.key, value, this.target);
    }
  }

  /**
   * Convenience accessors for class- and member-level metadata.
   *
   * @example
   * Refl.get.class("audit", Service);
   * Refl.get.method("audit", Service);
   */
  static get get() {
    const read = (
      kind: Exclude<DecoratorKind, "field" | "accessor">,
      key: string | symbol,
      target: Class | Function,
    ) =>
      new this(Refl.getContextKey(key, kind), target).get();

    return {
      class(key: string | symbol, target: Class | Function) {
        return read("class", key, target);
      },
      method(key: string | symbol, target: Class | Function) {
        return read("method", key, target);
      },
      getter(key: string | symbol, target: Class | Function) {
        return read("getter", key, target);
      },
      setter(key: string | symbol, target: Class | Function) {
        return read("setter", key, target);
      },
    };
  }

  /** Returns the metadata array for this key, or `[]` when unset. */
  public get(): T[] {
    const existing = this.getReflect<T[]>();
    return Array.isArray(existing) ? existing : [];
  }

  /** Replaces the metadata array. */
  public set(value: T[]): this {
    this.setReflect(value);
    return this;
  }

  /** Appends a value to the metadata array. */
  public push(value: T): this {
    const current = this.get();
    current.push(value);
    return this.set(current);
  }

  /** Prepends a value to the metadata array. */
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

  // Overload 1: array of specific kinds.
  public static decorate<K extends DecoratorKind, V>(
    key: string | symbol,
    allowedKinds: K[],
    valueFactory: (context: DecoratorContextMap[K]) => V,
  ): <TTarget, TCtx extends DecoratorContextMap[K]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Overload 2: "all" kinds.
  public static decorate<V>(
    key: string | symbol,
    allowedKinds: "all",
    valueFactory: (context: DecoratorContextMap[DecoratorKind]) => V,
  ): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Implementation.
  public static decorate(
    key: string | symbol,
    allowedKinds: DecoratorKind[] | "all",
    valueFactory: (context: any) => any,
  ) {
    return function (target: any, context: any) {
      if (!context) {
        throw new TypeError(
          "Refl.decorate must be applied as a standard decorator",
        );
      }

      const kind = (context.kind ?? "class") as DecoratorKind;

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
   * Restricts {@link decorate} to class decorators and type-checks that the
   * decorated class produces `TExpectedInstance`.
   */
  public static decorateClass<TExpectedInstance, V>(
    key: string | symbol,
    valueFactory: (context: DecoratorContextMap["class"]) => V,
  ): <TTarget extends abstract new (...args: any[]) => TExpectedInstance>(
    target: TTarget,
    context: DecoratorContextMap["class"],
  ) => TTarget | void {
    return Refl.decorate(key, ["class"], valueFactory as any) as any;
  }

  // Overload 1: array of specific kinds.
  public static decorateArray<K extends DecoratorKind, V>(
    key: string | symbol,
    allowedKinds: K[],
    values: any[],
  ): <TTarget, TCtx extends DecoratorContextMap[K]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Overload 2: "all" kinds.
  public static decorateArray<V>(
    key: string | symbol,
    allowedKinds: "all",
    values: any[],
  ): <TTarget, TCtx extends DecoratorContextMap[DecoratorKind]>(
    target: TTarget,
    context: TCtx,
  ) => TTarget | void;

  // Implementation.
  public static decorateArray(
    key: string | symbol,
    allowedKinds: DecoratorKind[] | "all",
    values: any[],
  ) {
    return function (target: any, context: any) {
      if (!values.length) return target;
      if (!context) {
        throw new TypeError(
          "Refl.decorateArray must be applied as a standard decorator",
        );
      }

      const kind = (context.kind ?? "class") as DecoratorKind;

      if (allowedKinds !== "all" && !allowedKinds.includes(kind)) {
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
        for (const value of values) {
          new Refl(metadataKey, target).push(value);
        }
      } else {
        context.addInitializer(function (this: any) {
          for (const value of values) {
            new Refl(metadataKey, this, context.name).push(value);
          }
        });
      }

      return target;
    };
  }
}
