# Oven usage

Oven wraps Bun's JavaScript bundler. `Roll` runs TypeScript declaration generation and bundles declarations with Rollup. `Cmd` runs commands.

## Requirements and migration

Bun **1.4.0 or newer** is required. The package was built and tested on Bun 1.4.0 and 1.4.5. The 1.4.0 minimum covers the nested split-entry chunk URL behavior tested by this project. Install dependencies with `bun install`; install TypeScript and make `tsc` available on `PATH` when using `Roll.tsc()`.

`Oven.build()` is the compatibility API: it resolves to the Oven instance and logs unsuccessful Bun results or thrown errors. For checked pipelines, use `buildResult()`. It resolves with Bun's complete `BuildOutput`; by default `throw` is false, so inspect `success` and `logs`. Set `build: { throw: true }` to request Bun's thrown failure behavior. Configuration/build errors and callback errors reject the promise. `outputs`, `logs`, and metadata such as `metafile` remain Bun-owned fields.

## Build JavaScript

```ts
import { Oven } from "./src";

const oven = new Oven({
  dir: "./src",
  files: ["index.ts"],
  out: "./dist",
  target: "bun",
  split: false,
});

const result = await oven.buildResult();
if (!result.success) {
  console.error(result.logs);
  throw new Error("JavaScript build failed");
}
```

The constructor's source defaults are `files: ["."]`, `dir: "./src"`, `target: "bun"`, `out: "./dist"` (or `"./client"` for browser), `split: true`, `packages: "bundle"`, empty `define`, `external`, and `drop`, no plugins, `css: "file"`, and all minify switches enabled. `base` (default `""`) is appended to both source and output directory strings. Entry paths are formed from `dir` and `files`; use `files` explicitly for normal entry files.

Default names are `[dir]/[name].[ext]` for entries, `[dir]/[name]-[hash].[ext]` for chunks, and `[dir]/[name].[ext]` for assets. `hashAsset: true` changes only the fallback asset pattern to `[dir]/[name]-[hash].[ext]`. Bun's output naming string is accepted as an entry template; an object accepts any combination of `entry`, `chunk`, and `asset`. Supplied patterns pass through unchanged, missing patterns use Oven defaults, and an explicit asset pattern wins over `hashAsset`.

### Oven options

Oven-owned top-level options are applied after `build`, and therefore take precedence. The table lists each option and its default/ownership.

| Option | Default | Purpose and precedence |
| --- | --- | --- |
| `files` | `["."]` | Entry paths relative to `dir`; maps to Bun `entrypoints`. |
| `dir` | `"./src"` | Source directory. |
| `out` | `"./dist"` or `"./client"` | Output directory; maps to Bun `outdir`. |
| `base` | `""` | Suffix appended to source and output directory strings. |
| `target` | `"bun"` | Bun, browser, or Node.js target. |
| `split` | `true` | Maps to Bun `splitting`. |
| `minify` | `identifiers`, `whitespace`, and `syntax` are `true` | Accepts a boolean or partial object; `keepNames` is available. |
| `define` | `{}` | Values are JSON serialized; function values are called first. |
| `packages` | `"bundle"` | Bun package handling: `"bundle"` or `"external"`. |
| `external` | `[]` | Package/module names kept external. |
| `drop` | `[]` | Expressions to drop, such as `"console"`. |
| `plugins` | `[]` | Bun build plugins. |
| `naming` | Oven naming patterns | Bun naming string for entries or partial `{ entry, chunk, asset }` templates. |
| `hashAsset` | `false` | Adds `-[hash]` to the fallback asset pattern; explicit `naming.asset` wins. |
| `css` | `"file"` | Selects Bun's `.css` loader: `"file"` or `"bundle"`; overrides `build.loader[".css"]`. |
| `jsx` | Bun default | JSX transform settings. If omitted, Bun can read the project tsconfig. |
| `tsconfig` | Bun default | Optional custom tsconfig path/directory. |
| `sourcemap` | Bun default | `true`, `false`, `"none"`, `"linked"`, `"external"`, or `"inline"`. |
| `successFN` | none | Legacy async zero-argument success callback. |
| `build` | `{}` | Other native Bun options listed below. Oven-owned keys are reserved and cannot override top-level settings, even if those fields are unset. |

The locked Bun 1.4 option set is tracked by `test/build-config.types.ts`. Its remaining options pass through in `build`:

| Passthrough options | Notes |
| --- | --- |
| `allowUnresolved`, `banner`, `bytecode`, `bytecodeDepth`, `check`, `compile`, `conditions` | Native Bun behavior and constraints apply. `compile` may require `splitting: false`; `compile.outfile` is Bun-owned. |
| `deprecatedNamespaceObjectSetters`, `emitDCEAnnotations`, `env`, `features`, `files`, `footer`, `format` | `files` here is Bun's virtual-file map; entrypoints remain controlled by Oven's `files`. |
| `ignoreDCEAnnotations`, `loader`, `metafile`, `minChunkSize`, `modulePreload`, `optimize`, `optimizeImports` | `loader` can configure extensions other than `.css`. |
| `publicPath`, `reactCompiler`, `reactCompilerOutputMode`, `reactFastRefresh`, `root`, `splitRequire`, `throw`, `treeShaking` | `throw` controls Bun's failure mode. `build: { throw: false }` is the `buildResult()` default; set true explicitly to request thrown build failures. |

These native keys are reserved for Oven top-level configuration: `entrypoints`, `outdir`, `target`, `splitting`, `minify`, `define`, `packages`, `external`, `drop`, `plugins`, `naming`, `jsx`, `sourcemap`, and `tsconfig`. Oven also sets `loader[".css"]` after merging `build.loader`.

Example passthrough:

```ts
new Oven({
  files: ["app.tsx"],
  css: "bundle",
  build: { banner: "/* built */", format: "esm", publicPath: "/assets/", metafile: true },
});
```

### Names, JSX, and source maps

```ts
new Oven({
  files: ["app.tsx"],
  naming: { entry: "entries/[name].mjs", chunk: "chunks/[name]-[hash].mjs" },
  jsx: { runtime: "automatic", importSource: "yvee" },
  sourcemap: "external",
});
```

If `jsx`, `tsconfig`, or `sourcemap` is omitted, Oven leaves the corresponding native field unset, preserving Bun defaults. JSX's optional keys are `runtime`, `importSource`, `factory`, `fragment`, `sideEffects`, and `development`. `"external"` emits a map without a `sourceMappingURL` comment; `"linked"` writes a map and adds a comment; `"inline"` embeds the map. Source map publication is the caller's choice.

### Build results, callbacks, and watch

`buildResult(onSuccess?)` returns the native result intact. Its optional callback takes the result and may be async. On success, Oven first awaits the legacy `successFN`/`onsuccess` callback, then the per-call callback. Each runs at most once. If the build returns `success: false`, neither callback runs. A rejected callback rejects `buildResult()` and prevents a later callback from running. `build()` keeps its `Promise<this>` result, logging, empty-file no-op, and legacy callback behavior.

`oven.watch(condition?, onRebuild?)` does not perform an initial build. It keeps the predicate, leading-edge one-second throttle, and one active rebuild. The observer runs once for each attempted rebuild and receives `{ filename, result }` for a returned Bun result or `{ filename, error }` for a thrown clear/build/callback error. A returned unsuccessful result is reported as a result. Observer failures are logged, and the build gate resets after failure. The exported standalone helper remains `watch(dir, callback, condition?)`.

```ts
const oven = new Oven({ files: ["index.ts"] });
await oven.buildResult(async (result) => {
  if (!result.success) console.error(result.logs);
});
await oven.watch((filename) => filename.endsWith(".ts"), (event) => {
  if ("error" in event) console.error(event.filename, event.error);
  else if (!event.result.success) console.error(event.filename, event.result.logs);
});
```

## Declaration files with Roll

`Roll` reads from `./types` and writes under `./dist` by default. The package `tsconfig.json` emits declaration files into `types`.

```ts
import { Roll } from "./src";

const roll = new Roll({ input: "./index.d.ts" }).paths({ "@": "." });
await roll.tscResult({ clear: true, path: "./tsconfig.json" });
const output = await roll.outputResult({ file: "./index.d.ts", format: "es" });
```

`tscResult({ clear?, path? })` optionally removes `Roll.dir` with recursive, forceful removal, then runs `tsc` without a shell. Its argv preserves spaces in `path`; it returns `{ exitCode, stdout, stderr }` and rejects on spawn, signal, or nonzero exit with captured diagnostics. The constructor's `tsconfig` controls `rollup-plugin-dts`; `tsc({ path })` selects the compiler config. `outputResult()` resolves the output file under `out`, defaults format to `"es"`, returns `RollupOutput`, and closes the Rollup bundle after success or failure. A primary construction/write error is preserved if close also fails; a standalone close failure rejects. Aliases and warnings are configured as before. `tsc()` keeps `Promise<void>`, while legacy `output()` logs failures and resolves.

Manual alias replacements resolve relative to `dir`; aliases match both the exact name and subpaths (for example `@` and `@/model`). Warnings are hidden by default. Set `warnings: true` in the constructor to route warnings to `onwarn` or Rollup's default handler.

## Commands with Cmd

```ts
import { Cmd } from "./src";

const result = await Cmd(["node", "-e", "console.log('ok')"]);
```

`Cmd(argv)` spawns without a shell, drains stdout and stderr concurrently, and resolves with `{ exitCode, stdout, stderr }`. Spawn, signal, and nonzero exit errors reject with command context; `CmdError` exposes `command`, `exitCode`, `stdout`, and `stderr`. `Cmd(string)` retains the legacy semicolon-separated sequential behavior and `Promise<void>` result. It splits commands at semicolons and arguments at spaces; quoting, shell expansion, and pipes are not interpreted.

## Clean output

`oven.clear({ exclude?, all? })` recursively removes files below `out`. Missing output paths are accepted. Hidden entries are always skipped; `.html` files and excluded basenames are skipped unless `all: true` is set, which includes both. Empty directories are removed. The output directory itself is removed if it becomes empty. The method returns the Oven instance. Use a dedicated output directory and avoid files that need to remain there.

## Build this package

From `packages/oven`, run `bun run build`. The builder clears output, checks `Oven.buildResult()`, runs checked declaration generation, then checked declaration bundling. A failed phase exits nonzero and prints its phase and available diagnostics. The package exports `Oven`, `Roll`, `Cmd`, and standalone `watch`; only `dist` is published.

## Runtime-tested versions

The isolated self-build, package entry import, and Oven test suite are acceptance checks on Bun 1.4.0 and 1.4.5. Filesystem notification delivery depends on the host; watcher tests that need real events may skip if the runtime does not deliver them.
