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
type _build = Omit<
  Parameters<typeof Bun.build>[0],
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
  minify?: _minify;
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
        await callback(filename);
      } catch (e) {
        console.error(e);
      }
    },
  );

  process.on("SIGINT", () => {
    console.log("\nwatcher closed...");
    watcher.close();
    process.exit(0);
  });

  return watcher;
}

// ---  ---------------------------------------------------------------

export class Oven {
  dir: string;
  out: string;
  split: boolean;
  minify: _minify;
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
    this.buildOptions = buildOptions;

    this.out =
      (out ? out : target === "browser" ? "./client" : "./dist") + base;

    this.split = split;

    this.files = files.map((m) => (this.dir + "/" + m).replaceAll("//", "/"));

    isDir(this.out);
    // ---  ---------------------------------------------------------------

    this.hashAsset = hashAsset === undefined ? false : hashAsset;
    this.minify = { identifiers: true, whitespace: true, syntax: true };

    // ---  ---------------------------------------------------------------
    this.external = external;
    this.drop = drop;
    this.plugins = plugins;

    this.successFN = successFN;
    Object.assign(this.minify, minify);
    Object.assign(this.define, define);
  }
  set onsuccess(fn: () => Promise<void>) {
    this.successFN = fn;
  }
  async build(status: watchStatus = { building: false }) {
    const asset = `[dir]/[name]${this.hashAsset ? "-[hash]" : ""}.[ext]`;

    if (this.files.length) {
      try {
        const Build = await Bun.build({
          ...this.buildOptions,
          ...(this.jsx === undefined ? {} : { jsx: this.jsx }),
          ...(this.sourcemap === undefined
            ? {}
            : { sourcemap: this.sourcemap }),
          ...(this.tsconfig === undefined ? {} : { tsconfig: this.tsconfig }),
          entrypoints: this.files,
          outdir: this.out,
          splitting: this.split,
          minify: this.minify,
          target: this.target,
          naming: {
            chunk: "[dir]/[name]-[hash].[ext]",
            entry: "[dir]/[name].[ext]",
            asset,
          },
          define: {
            ...ProcessDefine(this.define),
          },
          loader: {
            ...this.buildOptions.loader,
            ".css": this.css === "bundle" ? "css" : "file",
          },
          packages: this.packages,
          external: this.external,
          drop: this.drop,
          plugins: this.plugins,
        });

        if (Build.success) {
          // run fn here

          try {
            await this.successFN?.();
            logDate("builder");
            //
            status.building = false;
          } catch (e) {
            console.log(e);
          }
        } else {
          console.log(Build.logs);
        }
      } catch (e) {
        status.building = false;
        console.log(e);
      }
    }

    return this;
  }
  async watch(condition: (filename: string) => boolean = () => true) {
    let status: watchStatus = {
      building: false,
    };

    return watch(
      this.dir,
      async () => {
        if (status.building) return;
        status.building = true;
        this.clearing && (await this.clear());
        try {
          await this.build(status);
        } catch (e) {
          status.building = false;
          console.error(e);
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
      const entries = await readdir(_PATH);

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
