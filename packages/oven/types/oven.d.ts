import type { BunPlugin } from "bun";
type _minify = {
    identifiers?: boolean;
    whitespace?: boolean;
    syntax?: boolean;
    keepNames?: boolean;
};
type NativeBuildOptions = Parameters<typeof Bun.build>[0];
type NativeBuildResult = Awaited<ReturnType<typeof Bun.build>>;
type NativeNaming = NativeBuildOptions["naming"];
type BuildObserver = {
    filename: string;
    result: NativeBuildResult;
} | {
    filename: string;
    error: unknown;
};
/**
 * JSX transform options forwarded to `Bun.build`.
 *
 * Omit the whole object (or an individual key) to keep Bun's defaults, which
 * read the project's `tsconfig.json` (`jsx`, `jsxFactory`,
 * `jsxFragmentFactory`, `jsxImportSource`).
 */
type _jsx = {
    /** Transform to use: the automatic runtime injects imports, classic calls a factory. */
    runtime?: "automatic" | "classic";
    /** Module that provides the automatic runtime, e.g. `"yvee"` for `yvee/jsx-runtime`. */
    importSource?: string;
    /** Classic-runtime factory function, e.g. `"dom"`. */
    factory?: string;
    /** Classic-runtime fragment factory, e.g. `"frag"`. */
    fragment?: string;
    /** Treat JSX factories as side-effect free (automatic runtime only). */
    sideEffects?: boolean;
    /** Emit the development runtime (`jsxDEV`) instead of the production one. */
    development?: boolean;
};
/**
 * Source-map mode forwarded to `Bun.build`.
 *
 * Prefer `"external"` for build pipelines that must not reference maps from the
 * emitted JavaScript; `"linked"` and `"inline"` add a `sourceMappingURL`
 * comment, and `"inline"` embeds the whole map in the JavaScript bundle.
 */
type _sourcemap = "none" | "linked" | "inline" | "external" | boolean;
/** Bun.build options not already represented by Oven's top-level options. */
type _build = Omit<NativeBuildOptions, "entrypoints" | "outdir" | "target" | "splitting" | "minify" | "define" | "packages" | "external" | "drop" | "plugins" | "naming" | "jsx" | "sourcemap" | "tsconfig">;
type ovenOptions = {
    files?: string[];
    target?: "browser" | "bun" | "node";
    define?: Record<string, any>;
    hashAsset?: boolean;
    external?: string[];
    packages?: "external" | "bundle";
    drop?: string[];
    plugins?: BunPlugin[];
    out?: string;
    dir?: string;
    base?: string;
    minify?: _minify | boolean;
    split?: boolean;
    successFN?: () => Promise<void>;
    /** JSX transform options forwarded to `Bun.build`; unset keys keep Bun's defaults. */
    jsx?: _jsx;
    /** Source-map mode forwarded to `Bun.build`; omit to keep Bun's default (no map). */
    sourcemap?: _sourcemap;
    /** Custom `tsconfig.json` path (or directory containing one) used by the build. */
    tsconfig?: string;
    /** CSS handling for CSS imports: emit a bundled stylesheet or treat CSS as an asset file. */
    css?: "bundle" | "file";
    /** Bun naming string or partial template object. Unset fields keep Oven defaults. */
    naming?: NativeNaming;
    /** Additional `Bun.build()` options not covered by Oven's top-level options. */
    build?: _build;
};
export declare function watch(dir: string, callback: (filename: string) => void | Promise<void>, condition?: (filename: string) => boolean): Promise<import("fs").FSWatcher>;
export declare class Oven {
    dir: string;
    out: string;
    split: boolean;
    minify: Exclude<NativeBuildOptions["minify"], undefined>;
    hashAsset: boolean;
    drop: any;
    files: string[];
    external: string[];
    packages: "external" | "bundle";
    plugins: BunPlugin[];
    exclude: string[];
    clearAll: boolean;
    target: "browser" | "bun" | "node";
    define: Record<string, any>;
    jsx?: _jsx | undefined;
    sourcemap?: _sourcemap | undefined;
    tsconfig?: string | undefined;
    css: "bundle" | "file";
    naming?: NativeNaming;
    buildOptions: _build;
    private clearing?;
    protected successFN?: (() => Promise<void>) | undefined;
    constructor({ files, target, dir, out, split, base, define, external, packages, drop, plugins, hashAsset, minify, successFN, jsx, sourcemap, tsconfig, css, naming, build: buildOptions, }?: ovenOptions);
    set onsuccess(fn: () => Promise<void>);
    private buildConfig;
    /** Build and return Bun's complete output, including diagnostics and metadata. */
    buildResult(onSuccess?: (result: NativeBuildResult) => void | Promise<void>): Promise<NativeBuildResult>;
    build(status?: watchStatus): Promise<this>;
    watch(condition?: (filename: string) => boolean, onRebuild?: (observation: BuildObserver) => void | Promise<void>): Promise<import("fs").FSWatcher>;
    clear(c?: {
        exclude?: string[];
        all?: boolean;
    }): Promise<this>;
}
type watchStatus = {
    building: boolean;
};
export {};
