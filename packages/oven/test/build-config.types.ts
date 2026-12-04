import type { Oven } from "../src/index";

type KeysOfUnion<T> = T extends unknown ? keyof T : never;
type NativeOptions = KeysOfUnion<Parameters<typeof Bun.build>[0]>;
type OvenOptions = NonNullable<ConstructorParameters<typeof Oven>[0]>;
type OvenPassthrough = KeysOfUnion<NonNullable<OvenOptions["build"]>>;

// Compare the public paths with the Bun declarations locked by this workspace.
// When updating the Bun types, review each new or removed key in the usage guide.
type Owned =
  | "define"
  | "drop"
  | "entrypoints"
  | "external"
  | "jsx"
  | "minify"
  | "naming"
  | "outdir"
  | "packages"
  | "plugins"
  | "sourcemap"
  | "splitting"
  | "target"
  | "tsconfig";

type Passthrough =
  | "allowUnresolved"
  | "banner"
  | "bytecode"
  | "bytecodeDepth"
  | "check"
  | "compile"
  | "conditions"
  | "deprecatedNamespaceObjectSetters"
  | "emitDCEAnnotations"
  | "env"
  | "features"
  | "files"
  | "footer"
  | "format"
  | "ignoreDCEAnnotations"
  | "loader"
  | "metafile"
  | "minChunkSize"
  | "modulePreload"
  | "optimize"
  | "optimizeImports"
  | "publicPath"
  | "reactCompiler"
  | "reactCompilerOutputMode"
  | "reactFastRefresh"
  | "root"
  | "splitRequire"
  | "throw"
  | "treeShaking";

type ExpectNever<T extends never> = T;
export type BuildOptionCoverage = [
  ExpectNever<Exclude<NativeOptions, Owned | Passthrough>>,
  ExpectNever<Exclude<Owned | Passthrough, NativeOptions>>,
  ExpectNever<Extract<Owned, Passthrough>>,
  ExpectNever<Exclude<Passthrough, OvenPassthrough>>,
  ExpectNever<Exclude<OvenPassthrough, Passthrough>>,
];

// Additive public configuration and native result callback usage.
const additive: ConstructorParameters<typeof Oven>[0] = {
  naming: { entry: "entries/[name].mjs", chunk: "shared/[name]-[hash].mjs" },
  minify: { keepNames: true },
  build: { banner: "/* fixture */", throw: false },
};
void additive;

const booleanMinify: ConstructorParameters<typeof Oven>[0] = { minify: false };
void booleanMinify;
