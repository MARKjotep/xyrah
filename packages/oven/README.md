# @xyrah/oven

Bun × Rollup package builder — a small toolkit for building packages with [Bun](https://bun.sh/).

- **`Oven`** — bundles JavaScript/TypeScript with [`Bun.build()`](https://bun.com/docs/bundler): entrypoints, code splitting, minify, `define`, externals, assets, watch mode, and output cleaning.
- **`Roll`** — bundles TypeScript declaration files into a single `.d.ts` with Rollup and `rollup-plugin-dts`, and shells out to `tsc` to generate them.
- **`Cmd`** — runs simple command strings through `Bun.spawn()`.

## Requirements

- [Bun](https://bun.sh/) **≥ 1.3** — the implementation uses `Bun.build()` (including its `jsx`, `tsconfig` and `sourcemap` options) and `Bun.spawn()`.
- TypeScript available as `tsc` if you use `Roll.tsc()`.

## Install

```sh
bun add @xyrah/oven
```

## Build JavaScript with Oven

```ts
import { Oven } from "@xyrah/oven";

const oven = new Oven({
  dir: "./src",
  files: ["index.ts"],
  out: "./dist",
  target: "bun",
  split: false,
});

await oven.build();
```

`files` are entrypoints relative to `dir` (default `["index.ts"]`). The default output directory is `./dist` for `target: "bun"` and `./client` for `target: "browser"`. Set `split: true` to let Bun emit shared chunks; with one entrypoint and `split: false` you get a single bundle. A success callback can be set with the `successFN` option or the `onsuccess` setter.

CSS imports use the file loader by default, preserving Oven's existing behavior. Choose `css: "bundle"` to let Bun bundle imported CSS into a stylesheet associated with the JavaScript entry:

```ts
new Oven({ files: ["app.tsx"], css: "bundle" });
```

Additional `Bun.build()` settings are available through `build`, excluding options already provided by Oven (`entrypoints`, `outdir`, `target`, `splitting`, `minify`, `define`, `packages`, `external`, `drop`, `plugins`, `naming`, `jsx`, `sourcemap`, and `tsconfig`). For example:

```ts
new Oven({
  files: ["app.tsx"],
  css: "bundle",
  build: { format: "esm", publicPath: "/assets/" },
});
```

Oven still controls the options listed above. The `build` object is spread first, and Oven's corresponding settings take precedence. Loader overrides in `build.loader` apply to other extensions; Oven sets `.css` from the `css` option.

### Source maps

Pass `sourcemap` to forward Bun's source-map mode. Omit it to keep Bun's default (no map). The accepted values are `true`, `false`, `"none"`, `"linked"`, `"external"` and `"inline"`:

```ts
new Oven({
  files: ["app.tsx"],
  sourcemap: "external",
});
```

`"external"` emits a `.map` file without a `sourceMappingURL` comment, `"linked"` emits the map and adds the comment, and `"inline"` embeds the map in the JavaScript output. Choose a mode that matches how the package is distributed; publishing map data is the caller's decision.

### JSX

By default JSX follows Bun's defaults, which read your project's `tsconfig.json`. Point `jsx` and `jsxImportSource` at your runtime of choice — for example [`yvee`](https://www.npmjs.com/package/yvee):

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "yvee"
  }
}
```

```ts
new Oven({ files: ["app.tsx"] }); // picks up the tsconfig settings
```

To override the transform per build instead of relying on tsconfig, pass the `jsx` object (forwarded straight to `Bun.build()`), optionally with a custom `tsconfig` path:

```ts
const oven = new Oven({
  files: ["app.tsx"],
  jsx: { runtime: "automatic", importSource: "yvee" },
  // tsconfig: "./tsconfig.build.json",
});
```

`jsx` accepts `runtime` (`"automatic"` | `"classic"`), `importSource`, `factory`, `fragment`, `sideEffects`, and `development`. Omit the object, or individual keys, to keep the defaults.

## Bundle declaration files with Roll

`Roll` reads declaration inputs from `./types` by default and writes under `./dist`. It pairs with a `tsconfig.json` whose `outDir` emits declarations into `types`:

```ts
import { Roll } from "@xyrah/oven";

const roll = new Roll({ input: "./index.d.ts" }).paths();

await roll.tsc(); // runs `tsc` to emit declarations into ./types
await roll.output({ file: "./index.d.ts", format: "es" }); // writes dist/index.d.ts
```

Pass manual aliases to `.paths({ "@": "." })`. Targets resolve relative to `Roll.dir` (default `./types`); `@` matches both `@` and `@/…`. Calling `.paths()` without arguments sets an empty alias map.

Rollup warnings are hidden by default. Set `warnings: true` in the `Roll` constructor to show them, including unresolved-import warnings. With warnings enabled, a supplied `onwarn` handler is used. Build errors are still reported.

## Watch, clean, and run commands

```ts
// Rebuild on change (at most one build per second, closed on Ctrl+C).
// Run build() first; watch() does not perform an initial build.
await oven.watch((filename) => filename.endsWith(".ts"));

// Remove files under the output directory (hidden entries and .html are skipped).
await oven.clear({ exclude: ["keep.js"] });

// Run commands through Bun.spawn.
import { Cmd } from "@xyrah/oven";
await Cmd("tsc", true);
```

## Build this package

```sh
bun install
bun run build # runs builder.ts: bundle src with Oven, then tsc + Roll for dist/index.d.ts
```

Only `dist` is published (`main`/`types`/`exports` point at `dist/index.js` and `dist/index.d.ts`).

## Documentation

Full option tables and implementation notes live in [`doc/usage.md`](./doc/usage.md).

## License

[MIT](./LICENSE)
