import type { BunPlugin } from "bun";
import { isDir, logDate } from "./@";
import { watch as fsWatch } from "node:fs";
import { readdir, rm, rmdir, stat, unlink } from "node:fs/promises";
import path from "node:path";

// ---  ---------------------------------------------------------------

type _minify = {
  identifiers?: boolean;
  whitespace?: boolean;
  syntax?: boolean;
  keepNames?: boolean;
};

type NativeBuildOptions = Parameters<typeof Bun.build>[0];
type NativeBuildResult = Awaited<ReturnType<typeof Bun.build>>;
type NativeNaming = NativeBuildOptions["naming"];
type BuildObserver =
  | { filename: string; result: NativeBuildResult }
  | { filename: string; error: unknown };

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
type _build = Omit<
  NativeBuildOptions,
  | "entrypoints"
  | "outdir"
  | "target"
  | "splitting"
  | "minify"
  | "define"
  | "packages"
  | "external"
  | "drop"
  | "plugins"
  | "naming"
  | "jsx"
  | "sourcemap"
  | "tsconfig"
>;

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

export async function watch(
  dir: string,
  callback: (filename: string) => void | Promise<void>,
  condition: (filename: string) => boolean = () => true,
) {
  let lastRun = 0;

  const watcher = fsWatch(
    dir,
    { recursive: true },
    async (_event, filename) => {
      if (!filename || !condition(filename)) return;

      const now = Date.now();
      if (now - lastRun < 1000) return;
      lastRun = now;

      try {
        await callback(String(filename));
      } catch (e) {
        console.error(e);
      }
    },
  );

  const onSigint = () => {
    console.log("\nwatcher closed...");
    watcher.close();
    process.exit(0);
  };
  process.on("SIGINT", onSigint);
  watcher.once("close", () => process.removeListener("SIGINT", onSigint));

  return watcher;
}

// ---  ---------------------------------------------------------------

export class Oven {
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
  exclude: string[] = [];
  clearAll: boolean = false;
  target: "browser" | "bun" | "node";
  define: Record<string, any> = {};
  jsx?: _jsx | undefined;
  sourcemap?: _sourcemap | undefined;
  tsconfig?: string | undefined;
  css: "bundle" | "file";
  naming?: NativeNaming;
  buildOptions: _build;
  private clearing?: boolean = false;
  protected successFN?: (() => Promise<void>) | undefined;
  constructor({
    //
    files = ["."],
    target = "bun",
    dir = "./src",
    out,
    split = true,
    base = "",
    // ---  ---------------------------------------------------------------
    define = {},
    external = [],
    packages = "bundle",
    drop = [],
    plugins = [],
    hashAsset,
    minify = {},
    successFN,
    jsx,
    sourcemap,
    tsconfig,
    css = "file",
    naming,
    build: buildOptions = {},
  }: ovenOptions = {}) {
    //
    this.target = target;
    this.dir = dir + base;
    this.packages = packages;
    this.jsx = jsx;
    this.sourcemap = sourcemap;
    this.tsconfig = tsconfig;
    this.css = css;
    this.naming = naming;
    this.buildOptions = buildOptions;

    this.out =
      (out ? out : target === "browser" ? "./client" : "./dist") + base;

    this.split = split;

    this.files = files.map((m) => (this.dir + "/" + m).replaceAll("//", "/"));

    isDir(this.out);
    // ---  ---------------------------------------------------------------

    this.hashAsset = hashAsset === undefined ? false : hashAsset;
    this.minify = typeof minify === "boolean"
      ? minify
      : { identifiers: true, whitespace: true, syntax: true, ...minify };

    // ---  ---------------------------------------------------------------
    this.external = external;
    this.drop = drop;
    this.plugins = plugins;

    this.successFN = successFN;
    Object.assign(this.define, define);
  }
  set onsuccess(fn: () => Promise<void>) {
    this.successFN = fn;
  }

  private buildConfig(): NativeBuildOptions {
    const buildOptions = { ...this.buildOptions } as NativeBuildOptions;
    delete buildOptions.jsx;
    delete buildOptions.sourcemap;
    delete buildOptions.tsconfig;
    const defaultAsset = `[dir]/[name]${this.hashAsset ? "-[hash]" : ""}.[ext]`;
    const defaultNaming = {
      entry: "[dir]/[name].[ext]",
      chunk: "[dir]/[name]-[hash].[ext]",
      asset: defaultAsset,
    };
    const naming = typeof this.naming === "string"
      ? { ...defaultNaming, entry: this.naming }
      : { ...defaultNaming, ...this.naming };

    return {
      ...buildOptions,
      ...(this.jsx === undefined ? {} : { jsx: this.jsx }),
      ...(this.sourcemap === undefined ? {} : { sourcemap: this.sourcemap }),
      ...(this.tsconfig === undefined ? {} : { tsconfig: this.tsconfig }),
      entrypoints: this.files,
      outdir: this.out,
      splitting: this.split,
      minify: this.minify,
      target: this.target,
      naming,
      define: { ...ProcessDefine(this.define) },
      loader: {
        ...this.buildOptions.loader,
        ".css": this.css === "bundle" ? "css" : "file",
      },
      packages: this.packages,
      external: this.external,
      drop: this.drop,
      plugins: this.plugins,
    };
  }

  /** Build and return Bun's complete output, including diagnostics and metadata. */
  async buildResult(
    onSuccess?: (result: NativeBuildResult) => void | Promise<void>,
  ): Promise<NativeBuildResult> {
    return Bun.build({
      ...this.buildConfig(),
      throw: this.buildOptions.throw ?? false,
    }).then(async (result) => {
      if (result.success) {
        await this.successFN?.();
        await onSuccess?.(result);
      }
      return result;
    });
  }

  async build(status: watchStatus = { building: false }) {
    try {
      if (this.files.length) {
        try {
          const result = await Bun.build(this.buildConfig());
          if (result.success) {
            await this.successFN?.();
            logDate("builder");
          } else console.log(result.logs);
        } catch (e) {
          console.log(e);
        }
      }
    } finally {
      status.building = false;
    }

    return this;
  }
  async watch(
    condition: (filename: string) => boolean = () => true,
    onRebuild?: (observation: BuildObserver) => void | Promise<void>,
  ) {
    let status: watchStatus = {
      building: false,
    };

    return watch(
      this.dir,
      async (filename) => {
        if (status.building) return;
        status.building = true;
        let observation: BuildObserver;
        try {
          if (this.clearing) await this.clear();
          const result = await this.buildResult();
          if (!result.success) console.log(result.logs);
          observation = { filename, result };
        } catch (e) {
          console.error(e);
          observation = { filename, error: e };
        }
        try {
          await onRebuild?.(observation);
        } catch (observerError) {
          console.error(observerError);
        } finally {
          status.building = false;
        }
      },
      condition,
    );
  }
  async clear(c: { exclude?: string[]; all?: boolean } = { exclude: [] }) {
    //
    if (c.exclude && c.exclude.length) this.exclude.push(...c.exclude);
    if (c.all !== undefined) this.clearAll = c.all;

    this.clearing = true;

    const recurse = async (_PATH: string) => {
      let entries: string[];
      try {
        entries = await readdir(_PATH);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }

      for (const ff of entries) {
        if (
          ff.startsWith(".") ||
          (!this.clearAll &&
            (ff.endsWith(".html") || this.exclude.includes(ff)))
        ) {
          continue;
        }

        const full = path.join(_PATH, ff);
        const s = await stat(full);

        if (s.isDirectory()) {
          await recurse(full);
        } else {
          await unlink(full);
        }
      }

      // ✅ after cleaning children, remove folder if empty
      const remaining = await readdir(_PATH);
      if (remaining.length === 0) {
        await rmdir(_PATH);
      }
    };

    await recurse(this.out);

    return this;
  }
}

const ProcessDefine = (define: Record<string, any>) => {
  return Object.fromEntries(
    Object.entries(define).map(([k, v]) => {
      let lv = v;
      if (typeof v === "function") {
        lv = v();
      }
      return [k, JSON.stringify(lv)];
    }),
  );
};

// ---  ---------------------------------------------------------------

type watchStatus = {
  building: boolean;
};
