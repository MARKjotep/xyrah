# @xyrah/oven

Bun × Rollup package builder. Oven builds JavaScript with [`Bun.build()`](https://bun.com/docs/bundler), while `Roll` emits and bundles declarations and `Cmd` runs checked argv commands.

## Requirements and migration

- Bun **1.4.0 or newer**. The package was built and tested with Bun 1.4.0 and 1.4.5. The 1.4.0 floor fixes nested split-entry chunk URLs used by Oven's output graph.
- TypeScript on `PATH` when using `Roll.tsc()` or `Roll.tscResult()`.

Install with `bun add @xyrah/oven`. Existing `build()` remains a logging, `Promise<this>` compatibility API. For build pipelines, migrate to `buildResult()` and check its `success` field: Bun reports many build errors as a resolved result when `throw` is false. `buildResult()` defaults to `throw: false`, honors an explicit `build.throw`, returns Bun's complete output, and runs callbacks only after success. Rejections from Bun or callbacks propagate.

## Build JavaScript

```ts
import { Oven } from "@xyrah/oven";

const oven = new Oven({
  dir: "./src",
  files: ["index.ts"],
  out: "./dist",
  target: "bun",
  split: false,
});

const result = await oven.buildResult();
if (!result.success) {
  throw new Error(result.logs.map((log) => log.message).join("\n"));
}
console.log(result.outputs);
```

Oven's source defaults are `dir: "./src"`, `files: ["."]`, `out: "./dist"` (or `"./client"` for browser target), `target: "bun"`, `split: true`, `packages: "bundle"`, `css: "file"`, and all minify switches enabled. Entrypoints are assembled from `dir` and `files`; `base` is appended to both source and output directory strings. Output names default to `[dir]/[name].[ext]` for entries, `[dir]/[name]-[hash].[ext]` for chunks and `[dir]/[name].[ext]` for assets. `hashAsset: true` adds `-[hash]` to the fallback asset name.

`naming` accepts Bun's string entry template or a partial `{ entry, chunk, asset }` object. Omitted fields keep Oven's defaults, and an explicit asset template takes precedence over `hashAsset`.

### CSS, JSX, and source maps

CSS imports use the file loader by default. Set `css: "bundle"` to emit a stylesheet. `build.loader` configures other extensions; Oven reserves `.css` and applies the `css` setting after the map.

If omitted, `jsx`, `tsconfig`, and `sourcemap` are left unset so Bun keeps its defaults, including JSX settings from the project's `tsconfig.json`. Pass `jsx` or a custom `tsconfig` to override them. Source-map modes are `true`, `false`, `"none"`, `"linked"`, `"external"`, and `"inline"`.

### Build hooks and watching

`successFN` and the `onsuccess` setter are legacy zero-argument callbacks. `buildResult(onSuccess)` awaits the configured callback first, then the optional result callback, each once after a successful build. A failed result calls neither. Callback rejection rejects the method.

`oven.watch(condition?, onRebuild?)` does not build at startup. It keeps the predicate and one-second leading-edge throttle. A rebuild observer receives `{ filename, result }` for a returned Bun result, including `success: false`, or `{ filename, error }` for a thrown clear, build, or success-callback error. Observer errors are logged by the watcher. The standalone `watch(dir, callback, condition?)` helper remains available.

## Declarations and commands

```ts
import { Cmd, Roll } from "@xyrah/oven";

const roll = new Roll({ input: "./index.d.ts" });
await roll.tscResult({ clear: true, path: "./tsconfig.json" });
const output = await roll.outputResult({ file: "./index.d.ts", format: "es" });
const command = await Cmd(["node", "-e", "console.log('ok')"]);
```

`tscResult()` returns captured command output and rejects on spawn, signal, or nonzero exit errors. `outputResult()` returns Rollup's `RollupOutput`, closes its bundle on success or failure, and preserves the primary write error. The legacy `tsc()` and `output()` methods retain their prior `Promise<void>` behavior; `output()` logs failures and resolves. `Cmd(string)` preserves the legacy sequential command-string behavior. `Cmd(argv)` runs without a shell, captures both output streams, and rejects with a `CmdError` carrying status and diagnostics.

## Oven option reference

Oven-owned top-level settings take precedence over `build`. The table includes the public configuration paths; the full defaults and explanations are in [the usage reference](./doc/usage.md#oven-options).

| Option | Default / native Bun key |
| --- | --- |
| `files`, `dir`, `out`, `base` | `["."]`, `"./src"`, target-specific output, `""`; `files` and `out` map to `entrypoints` and `outdir`. |
| `target`, `split`, `minify` | `"bun"`, `true`, all minifiers enabled; map to `target`, `splitting`, and `minify`. |
| `define`, `packages`, `external`, `drop`, `plugins` | `{}`, `"bundle"`, `[]`, `[]`, `[]`; Oven owns each corresponding Bun key. |
| `naming`, `hashAsset` | Oven entry/chunk/asset patterns, `false`; explicit `naming.asset` takes precedence. |
| `css`, `jsx`, `tsconfig`, `sourcemap` | `"file"`, Bun default, Bun default, Bun default; CSS overrides only `loader[".css"]`. |
| `successFN`, `build` | none, `{}`; callbacks run only after success, and `build` accepts native passthrough settings. |
| Native passthrough keys | `allowUnresolved`, `banner`, `bytecode`, `bytecodeDepth`, `check`, `compile`, `conditions`, `deprecatedNamespaceObjectSetters`, `emitDCEAnnotations`, `env`, `features`, `files` (virtual-file map), `footer`, `format`, `ignoreDCEAnnotations`, `loader`, `metafile`, `minChunkSize`, `modulePreload`, `optimize`, `optimizeImports`, `publicPath`, `reactCompiler`, `reactCompilerOutputMode`, `reactFastRefresh`, `root`, `splitRequire`, `throw`, `treeShaking`. |

Native `entrypoints`, `outdir`, `target`, `splitting`, `minify`, `define`, `packages`, `external`, `drop`, `plugins`, `naming`, `jsx`, `sourcemap`, and `tsconfig` are reserved for Oven's top-level options. Bun's `loader` passes through except Oven applies the `.css` selection last. The usage reference includes the full Bun option table and callback, watcher, and diagnostics examples.

## Build and published files

```sh
bun install
bun run build
```

The package builder checks the JavaScript result, declaration emission, and declaration bundling in sequence. A failed phase exits nonzero and reports its phase and diagnostics. Only `dist` is published; package exports point to `dist/index.js` and `dist/index.d.ts`.

## License

[MIT](./LICENSE)
