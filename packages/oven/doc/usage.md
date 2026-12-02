# Oven usage

Oven is a small build helper built around `Bun.build()`. `Roll` wraps Rollup for bundling TypeScript declaration files, and `Cmd` runs commands through Bun.

## Requirements

- [Bun](https://bun.sh/) installed. The implementation uses Bun APIs (`Bun.build()` and `Bun.spawn()`).
- Project dependencies installed with `bun install`.
- TypeScript installed and available as `tsc` if you use `Roll.tsc()`.

## Build JavaScript with Oven

From this repository, import the classes from `src`:

```ts
import { Oven } from "./src";

const oven = new Oven({
  dir: "./src",
  files: ["index.ts"],
  out: "./dist",
  target: "bun",
  split: false,
});

await oven.build();
```

`files` are entrypoints relative to `dir`. The default is `["index.ts"]`, which resolves to `./src/index.ts`; specify your own entry files for other project layouts. With one entrypoint, the default `split: false` produces one JavaScript bundle. Set `split: true` to allow Bun to emit shared chunks. Assets such as CSS can still be emitted as separate files. The default `dir` is `./src`; the default output directory is `./dist` for Bun and `./client` for browser builds.

### Oven options

| Option | Default | Purpose |
| --- | --- | --- |
| `files` | `["index.ts"]` | Entrypoint paths relative to `dir`. |
| `dir` | `"./src"` | Source directory. |
| `out` | `"./dist"` or `"./client"` | Build output directory. |
| `target` | `"bun"` | Bun, browser, or Node.js build target. |
| `split` | `false` | Enable code splitting when `true`; with one entrypoint, `false` produces one JS bundle. |
| `minify` | all enabled | Override `identifiers`, `whitespace`, or `syntax`. |
| `external` | `[]` | Package/module names to leave external. |
| `packages` | `"bundle"` | Bundle packages or leave them external. |
| `define` | `{}` | Values substituted at build time; function values are evaluated first. |
| `drop` | `[]` | Drop configured expressions, such as `"console"`. |
| `plugins` | `[]` | Bun build plugins. |
| `hashAsset` | `false` | Add a content hash to asset names. |
| `base` | `""` | Suffix appended to source and output directory strings. |
| `successFN` | none | Async callback called after a successful Bun build. |
| `jsx` | none | JSX transform options forwarded to `Bun.build()`; unset keys keep Bun's defaults, which read the project's `tsconfig.json`. |
| `sourcemap` | none | Source-map mode forwarded to `Bun.build()`: `true`, `false`, `"none"`, `"linked"`, `"external"` or `"inline"`. Omitted keeps Bun's default (no map). |
| `tsconfig` | none | Custom `tsconfig.json` path (or directory containing one) used by the build. |
| `css` | `"file"` | Use `"bundle"` to emit bundled CSS for CSS imports, or `"file"` to handle CSS as an asset. |
| `build` | `{}` | Additional `Bun.build()` options not listed above. Oven's top-level options take precedence; `entrypoints` and `outdir` remain controlled by `files` and `out`. |

For example, pass Bun options that Oven does not have dedicated top-level options for:

```ts
const oven = new Oven({
  files: ["app.tsx"],
  css: "bundle",
  build: {
    format: "esm",
    publicPath: "/assets/",
  },
});
```

`build.loader` can customize loaders for other extensions. Oven selects the `.css` loader from the `css` option.

### Source maps

Pass `sourcemap` to forward Bun's source-map mode. The accepted values are `true`, `false`, `"none"`, `"linked"`, `"external"` and `"inline"`. With `"linked"` Bun writes a `.map` file and appends a `sourceMappingURL` comment; `"external"` writes the `.map` file without the comment; `"inline"` embeds the map in the JavaScript output. `"none"`, `false` and an omitted option produce no map.

```ts
const oven = new Oven({
  files: ["app.tsx"],
  sourcemap: "external",
});
```

You can also set the success callback after construction:

```ts
oven.onsuccess = async () => {
  console.log("JavaScript build finished");
};
```

## JSX configuration

When no `jsx` option is passed, Bun's defaults apply and read the project's `tsconfig.json` (`jsx`, `jsxFactory`, `jsxFragmentFactory`, `jsxImportSource`). For an automatic-runtime library such as `yvee`, configure tsconfig:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "yvee"
  }
}
```

Passing `jsx` overrides the transform for that build without touching tsconfig:

```ts
const oven = new Oven({
  files: ["app.tsx"],
  jsx: { runtime: "automatic", importSource: "yvee" },
});
```

| Key | Purpose |
| --- | --- |
| `runtime` | `"automatic"` injects runtime imports; `"classic"` calls a factory. |
| `importSource` | Module providing the automatic runtime, e.g. `"yvee"` for `yvee/jsx-runtime`. |
| `factory` | Classic-runtime factory function. |
| `fragment` | Classic-runtime fragment factory. |
| `sideEffects` | Treat JSX factories as side-effect free (automatic runtime only). |
| `development` | Emit the development runtime (`jsxDEV`) instead of the production one. |

Omit the whole object, or individual keys, to keep the defaults. `tsconfig` selects a different `tsconfig.json` for the build; declaration bundling via `Roll` accepts its own `tsconfig` constructor option.

## Bundle declaration files with Roll

Rollup warnings are hidden by default. Use `new Roll({ input: "index.d.ts", warnings: true })` to enable them. A custom Rollup `onwarn` handler runs when `warnings` is enabled. Build errors are still reported.

`Roll` defaults to reading inputs from `./types` and writing output to `./dist`. In this repository, `tsconfig.json` emits declarations into `types`, so the following builds a single declaration entry from `types/index.d.ts`:

```ts
import { Roll } from "./src";

const roll = new Roll({
  input: "./index.d.ts",
  dir: "./types",
  out: "./dist",
});

await roll.output({ file: "./index.d.ts", format: "es" });
```

The output file is resolved under `out`, so this writes `dist/index.d.ts`. To generate declarations first, call `tsc()`:

```ts
await roll.tsc();
await roll.output({ file: "./index.d.ts", format: "es" });
```

`tsc()` runs the `tsc` executable. Its optional settings are `{ clear?: boolean; path?: string }`; `path` selects the config passed to `tsc -p` and is also used later by the declaration bundler. `clear: true` removes the configured declaration directory before compiling. After compilation, Roll checks that its configured declaration entry exists and reports an error if the TypeScript config's `outDir` does not match `Roll.dir`.

`Roll` also accepts Rollup input options, plus `dir`, `out`, `log`, and `tsconfig`. Pass manual aliases to `.paths({ "@": "." })`. Targets resolve relative to `dir` (default `./types`), and aliases match both the exact name and subpaths such as `@/model`. The optional `tsconfig` constructor option selects the config used by `rollup-plugin-dts`.

## Build this package

The root [`builder.ts`](../builder.ts) is the package build example. Its intended sequence is:

1. Bundle the package source with Oven.
2. Run TypeScript declaration generation after the JavaScript build succeeds.
3. Bundle the declaration entry into `dist/index.d.ts` with Roll.

The builder specifies `files: ["index.ts"]` and `split: false` to bundle the single package entrypoint into one JavaScript bundle. If emitted declarations contain aliases, configure them manually with `.paths({ "@": "." })`. This maps `@` to the declaration directory and also resolves `@/…` imports.

```ts
import { Oven, Roll } from "./src";

const oven = new Oven({
  files: ["index.ts"],
  split: false,
  external: ["rollup", "rollup-plugin-dts"],
});

const roll = new Roll({ input: "./index.d.ts" }).paths();

oven.onsuccess = async () => {
  await roll.tsc();
  await roll.output({ file: "./index.d.ts", format: "es" });
};

await oven.build();
```

Run the builder from the package root so its relative paths and `tsconfig.json` resolve as expected:

```sh
bun run builder.ts
```

The package metadata points to `dist/index.js` and `dist/index.d.ts`, and only `dist` is included in the published package.

## Watch source files

`watch()` listens for changes below the configured source directory and rebuilds when the optional predicate accepts a changed filename:

```ts
const oven = new Oven({ files: ["index.ts"] });

await oven.watch((filename) => filename.endsWith(".ts"));
```

`watch()` starts watching; it does not perform an initial build. Run `build()` first if you need an output immediately. The current watcher throttles accepted events to at most one build per second and is closed on `SIGINT` (Ctrl+C).

## Clear build output

`clear()` removes files under the configured output directory but leaves directory structure in place. By default, hidden entries and `.html` files are skipped. Pass exclusions by basename, or use `all: true` to include HTML files too:

```ts
await oven.clear({ exclude: ["keep.js"] });
await oven.clear({ all: true });
```

Only call this when `out` points to a directory that is safe to clean. The method rejects output paths that overlap the source directory, rejects a symlink as the output directory itself, and unlinks nested symlinks instead of following their targets.

## Run a command

```ts
import { Cmd } from "./src";

await Cmd("tsc", true);
```

The optional second argument enables a completion log. Commands run in sequence; semicolons separate commands, and single or double quotes keep whitespace inside one argument. A nonzero exit code or an unterminated quote rejects the promise. This is a small argument parser, not a shell: shell expansions and pipes are not interpreted.

## Current implementation notes

- `Oven.build()` rejects when Bun fails or the success callback throws. It resets the watcher's building state whether the build succeeds or fails.
- `Roll.output()` propagates Rollup errors and closes the Rollup bundle after writing. Declaration resolution uses the selected TypeScript config; the `rollup-plugin-dts` plugin is responsible for resolving its type graph.
- `Oven.clear()` skips hidden entries by default and leaves directories in place. Avoid pointing `out` at files you need; overlapping source and output paths are rejected.
- Paths are currently assembled partly by string concatenation. Prefer simple project-relative paths, and run the builder from the project root.
