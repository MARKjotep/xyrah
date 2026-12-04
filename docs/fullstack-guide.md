# XYRAH Stack Usage Guide

**XYRAH** is a fullstack TypeScript stack on **Bun**: **Xessa** CSS (`.cssx`), **Yvee** client apps, **Rossa** servers, and the **`@xyrah/oven`** bundler. This is a portable usage guide: everything needed to stand up and reason about an XYRAH app from this file plus the installed packages — setup skeleton, language/API reference, and version-pinned runtime behavior.

> **Renamed:** XYRAH was formerly known as ohmyqt; packages formerly under the `@ohmyqt` scope publish as `@xyrah`.

> **Part of the [XYRAH suite documentation](../README.md).** Package metadata was refreshed on 2026-12-04: `yvee` 0.1.7, `rossa` 0.1.7, and `@xyrah/oven` 0.0.6 (release-prep; not yet published). Rossa's 0.1.7 MCP and SQLite updates are reflected below; its detailed HTTP and file-transport probes remain pinned to the versions shown in those sections. Xessa's metadata and language docs were refreshed on 2026-11-29 for the linked local `@xessa/cli`/`@xessa/compiler` 0.1.7 checkout; 0.1.7 is release-prep and not yet published (0.1.5 is the latest published version). Re-probe after package upgrades. Per-framework entry points: [Xessa](xessa/README.md) · [Yvee](yvee/README.md) · [Rossa](rossa/README.md).

Last stack behavior probe: 2026-11-27 · Bun 1.4.5 (macOS). Xessa metadata/docs refreshed: 2026-11-29.

Rules of thumb:

- **Runtime wins over types and READMEs** where they disagree. Framework-behavior claims carry the version they were pinned at (e.g. "pinned at rossa 0.1.6"); re-probe after upgrading.
- **`package.json` wins over the table below** if versions drift; the installed `dist/*.d.ts` wins over prose.
- **Density over prose.** API facts are stated as behavior, not tutorial.

## Contents

1. [Stack at a glance](#stack-at-a-glance)
2. [Getting started](#getting-started)
3. [Xessa: CSS language reference](#xessa-css-language-reference)
4. [Xessa: component groups and collisions](#xessa-component-groups-and-collisions)
5. [Yvee: client quick reference](#yvee-client-quick-reference)
6. [Yvee deep reference](#yvee-deep-reference)
7. [Rossa: server quick reference](#rossa-server-quick-reference)
8. [Rossa deep reference](#rossa-deep-reference)
9. [Framework caveats](#framework-caveats)
10. [Where the full docs live](#where-the-full-docs-live)

## Stack at a glance

| Package           | Role                                                                 | Installed | Declared       |
| ----------------- | -------------------------------------------------------------------- | --------- | -------------- |
| `@xessa/cli`      | `xessa build/check/watch/clean/format` over `.cssx` sources          | 0.1.7     | local link     |
| `@xessa/compiler` | Pure-TS compiler: CSS + JS class map (+ optional `.d.ts`)            | 0.1.7     | local link     |
| `yvee`            | Client UI: reactive `State`, TSX, `@route` Pages, SSR + static export | 0.1.7     | ^0.1.7         |
| `rossa`           | Bun HTTP server: `@route` controllers, guards, SSE, WS, MCP           | 0.1.7     | local link     |
| `@xyrah/oven`      | Bundler over `Bun.build` (`Oven`, `Roll`, `Cmd`)                      | 0.0.6     | ^0.0.6         |
| [`@xyrah/u`](../packages/u/README.md) | Small helpers: async, crypto, dates, formatters, guards, HTTP, log, math, objects, transformers | 0.0.2 | link (local) |

- Versions checked against `node_modules/*/package.json` and the lockfile. Xessa is linked from the
  sibling `../xessa` checkout; its 0.1.7 packages are prepared but unpublished. Rossa is linked
  from the sibling `../rossa` checkout at 0.1.7. `@xyrah/u` is also a local `link:` package;
  `@xyrah/oven` is versioned.
- Bun at last verification: **1.4.5**. Oven requires Bun **1.4.0+**. Typing is not part of the build: Bun runs TypeScript directly. Without `@types/bun`, `Bun.*` globals and decorators need local stubs for `tsc`.
- Xessa is at **v0.1**: `.cssx` is the source extension while the language ID, packages, CLI and `XESSA####` diagnostics keep the Xessa name. The compiler has no runtime dependency and no browser runtime.

## Getting started

Four moving parts: a `.cssx` sheet per styled surface, a Yvee `app.tsx` plus browser entry, a Rossa server that delegates SSR to the built client, and a Bun bundle of the browser app.

### 1. Dependencies

```sh
bun add yvee rossa @xyrah/oven
bun add -d @xessa/cli@0.1.5 @xessa/compiler@0.1.5
```

`"type": "module"`. `@xessa/compiler` is the programmatic API; `@xessa/cli` is the CLI. The install
line uses the latest published Xessa release; 0.1.7 is currently available only from the local
source checkout (`link:../xessa/packages/compiler` and `link:../xessa/packages/cli`). `@xyrah/u`
(helpers such as `log`) is optional and usually consumed as a local `link:` dependency.

### 2. tsconfig

```jsonc
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "dom",
    "jsxFragmentFactory": "frag",
    "allowJs": true,
    "checkJs": false,
    "allowArbitraryExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleResolution": "bundler",
    "noEmit": true,
    "allowImportingTsExtensions": true
  }
}
```

- `allowArbitraryExtensions` types default-string CSS imports (`import css from "./app.css"`); the generated class map is plain JS covered by `allowJs` + `checkJs: false`.
- `allowImportingTsExtensions` is legal because `noEmit` is set.
- An `@/` path alias mapped onto the source root is conventional but optional; if used, map `@/*` to `./src` + `/*`.

### 3. CSS entry

```xessa
@setup {
  prefix: "home";
  css-dir: "..";
  map-dir: ".";
  map-name: "index.js";
}
```

A page entry at `pages/home/css/home.cssx` emits `pages/home/home.css` and `pages/home/css/index.js`. An app shell can be a separate entry (`prefix: "app"`, `css-name: "app.css"`, `map-name: "index.js"`). The route imports the emitted `.css`; the view imports the map. See [CSS import contract](#6-css-import-contract).

### 4. Yvee client

```tsx
// app.tsx
import { dom, frag, Page, route, State, Yvee } from "yvee";
import * as m from "./css";
import sharedcss from "./app.css";

const app = new Yvee({ history: true });
app.head({ css: sharedcss }); // global <link> stylesheet

@route("/")
class Home extends Page {
  title = State("Home");
  override head() { return <meta name="generator" content="Yvee" />; }
  override body() { return import("./pages/home/home.view"); }
}

app.register(Home);
app.Main((ctx) => <main class={[m.shell]}>{ctx}</main>);
export { app };
```

```tsx
// index.tsx (browser entry)
import { app } from "./app";
export default app.render();
```

### 5. Rossa server

```ts
// index.ts
import { ctx, Methods, Rossa, route } from "rossa";
import App from "../client"; // built client bundle (has withStatus)

const ROSSA = new Rossa({
  clientPath: "./client", // resolved from the parent of dirPath
  dirPath: "./src",
});

@route("/")
class home extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    const { html, status } = await App.withStatus({ url: req.url, signal: req.request.signal });
    return res.status(status).html(html);
  }
}

// Asset catch-all: register last. `:param` stops at `/`, so nested files need
// extra patterns.
@route("/:file")
@route("/:dir/:file")
@route("/:a/:b/:c")
class assets extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    return req.isFile ? res.fileServer() : res.null(404);
  }
}

ROSSA.register(home, assets);
export { ROSSA };
```

Start it with `ROSSA.serve({ tls })`; the annotated reference (and the `serve.ts` TLS shape) is in [Rossa: server quick reference](#rossa-server-quick-reference). `clientPath` resolves from the parent of `dirPath`, so `dirPath: "./src"` + `clientPath: "./client"` serves `<app-root>/client`. Omitting `tls` serves plain HTTP on Bun's default port 3000.

### 6. CSS import contract

- The **route** imports its emitted sheet as a default string and uses that value directly in `Page#head()`: `import pageCss from "./home.css"` → `<link rel="stylesheet" href={pageCss} />`.
- Bun's file loader returns a bundle-root-relative value (`./pages/home/home.css`); `<base href="/">` in the built HTML resolves it to the public URL. No folder anchoring or basename slicing.
- Keep the href expression **inside** `head()`. A module-scope CSS-string binding crashes the HTML build at oven 0.0.2 (Bun's in-process import of the app sees the CSS default as `{}`).
- **Never** use bare side-effect imports (`import "./home.css"`); the bundler does not support them anywhere.
- Views import only the class map (`import * as i from "./css"`). Static assets follow the same file-loader rule: import them and use the value as-is; Yvee resolves `./`/`../` hrefs against `base` (SSR and the client head writer), and passes absolute, protocol-relative, remote, fragment and `data:` values through byte-identical.

### 7. Build and run

```sh
bunx xessa check    # diagnostics for every entry, never writes
bunx xessa build    # compile .cssx entries discovered via include globs (default **/*.cssx)
bunx xessa watch    # rebuild affected entries on change
bunx xessa clean    # delete manifest-owned, unmodified outputs
bunx xessa format   # format sources (--check to verify only)
```

Bundle the browser app with oven (`Oven` over `Bun.build`; Bun's `"file"` loader makes a `.css` import resolve to the emitted path), then start the server entry (the file calling `ROSSA.serve`) with `bun`. Development needs no server bundle: the server imports the built client for SSR, so build the client first. Generated outputs (`.css`, `*.map.js`, `.cssx-manifest.json`, bundles) are pipeline-owned, never authored; `xessa clean` deletes only manifest-owned files whose hash still matches, and `build` prunes obsolete owned outputs after a successful full build.

### 8. Layout

```text
./src        app.tsx, index.tsx, css/app.cssx, pages/<page>/…
./client     generated browser bundle (+ optional per-route HTML)
./server     index.ts (Rossa app), serve.ts (serve)
./data       runtime SQLite files, if persisting
```

## Xessa: CSS language reference

Xessa is a CSS-first, property-centric stylesheet language: responsive values, theme overrides and nested selectors sit beside their base declarations and compile to ordinary CSS plus a static JS class map. Sources use `.cssx`. There is **no browser runtime** and no framework dependency — the compiler is build-time only, so styles are authored beside what they style and consumed through generated bindings.

```xessa
@setup {
  prefix: "home";
  css-dir: "..";
  map-dir: ".";
  map-name: "index.js";
}

@runtime {
  accent: #2563eb @dark #82aaff;
}

.page {
  display: flex;
  flex-direction: column;
  gap: 1rem @smd 1.4rem;
  color: $accent;

  &:hover { opacity: 0.9; }
  & > .title { font-size: 1.2rem @lg 1.5rem; }
}
```

With this source at `pages/home/css/home.cssx` the build writes `pages/home/home.css` (minified by default) and `pages/home/css/index.js`:

```js
export const page = "home-page";
export const title = "home-title";
```

Class maps are ESM modules with one `export const` per local class, in first-appearance order, no default export and — by default — no CSS side-effect import. Load the stylesheet separately (route `<link>`).

### Output configuration

File-level `@setup` controls one stylesheet; the optional project `xessa.config.json` only changes defaults or scopes discovery, so author output settings in `@setup`. Precedence: **defaults < project config < file `@setup` < explicit CLI flags**. `@setup` directories are exact and resolve relative to the source file; project-level `output.cssDir`/`output.mapDir` resolve from the workspace root and mirror the source path.

| Key              | Default         | Meaning                                                                                                                                      |
| ---------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `prefix`         | `""`            | Class-name prefix: `home` → `.home-page`.                                                                                                    |
| `css-dir`        | source dir      | CSS output directory; a comma-separated list writes the same sheet to each in-workspace directory (`css-dir: "..", "../../client"`).         |
| `css-name`       | `<stem>.css`    | CSS basename; must end in `.css`.                                                                                                            |
| `map-dir`        | source dir      | Class-map directory.                                                                                                                         |
| `map-name`       | `<stem>.map.js` | Class-map basename; must end in `.js`.                                                                                                       |
| `emit-css`       | `true`          | Write the stylesheet.                                                                                                                        |
| `emit-map`       | `true`          | Write the JS class map.                                                                                                                      |
| `map-types`      | `false`         | Also write `<stem>.d.ts` (`emit-types` is the deprecated alias).                                                                             |
| `source-map`     | `false`         | Write `<css-name>.map` beside the stylesheet.                                                                                                |
| `minify`         | `true`          | Compact generated whitespace; authored tokens/order are preserved. Set `false` for readable output.                                           |
| `map-inherit`    | `true`          | When `false`, a style-merged module keeps its rules but contributes no bindings to the importer's map.                                        |
| `import-css`     | `false`         | Prepend one side-effect CSS import to the map. Opt-in; leave off when a bundler emits CSS.                                                    |
| `media-grouping` | `"safe"`        | Conditional-run grouping: `safe` (adjacent only), `merge` (opt-in disjoint-family optimizer), `none`.                                          |
| `module`         | `false`         | Self-suppress own artifacts for an imported module: no CSS, map or declarations unless restored explicitly.                                   |

A project config is best kept to discovery scoping: `include` selects the sources to compile and defaults to `**/*.cssx` (e.g. narrow it to the source root). Explicit CLI file arguments select one entry.

```json
{
  "include": ["src/**/*.cssx"]
}
```

Declare custom media aliases in the stylesheet that uses them, not in the project config:

```xessa
@media-types {
  compact: (max-width: 500px);
  wide: (min-width: 1440px);
}
```

Aliases merge by key over the built-ins — `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px, `2xl` 1536px, plus `dark`, `light`, `portrait`, `landscape`, `print`, `reduced` — so a file may redefine `sm`; later definitions win and distinct keys accumulate. A project `media` map still merges beneath file aliases, but is discouraged for hand-authored overrides. There is no project-wide class prefix: each file authors its own `prefix`.

### Language essentials

- **Rules and declarations.** A rule is a selector plus declarations; Xessa declarations require semicolons for anything carrying a modifier or `$` reference (`XESSA1002` otherwise). A final plain CSS declaration may omit it.
- **Nesting.** `&` handles compound/sibling/complex nesting; a nested selector **without** `&` is a descendant (`.icon` inside `.button` ≡ `& .icon`). Selector lists split at top-level commas; attribute selectors pass through byte-for-byte; only class tokens are prefixed.
- **Inline media variants.** `padding: 8px @sm 12px @xl 20px` and `background: white @dark #181818 @xl+dark #101010`; `+` is logical **AND**. `!important` belongs to the segment it terminates and is never copied to another variant.
- **Rule-scoped conditions.** `@md { display: grid; & > .icon { width: 20px; } }`. Declare custom aliases at file level with `@media-types { compact: (max-width: 500px); }`, then use them as a modifier (`@compact`) or as a guard inside a rule (`@compact { … }`). Conditional blocks are rule-scoped only — top-level conditional blocks are not part of v0.1.
- **`@variables` (build-time).** `$spacing` inlines the value; `@use "./tokens.cssx" as t` exposes `$t.gutter`. A local definition shadows an unqualified import; two unqualified imports exporting the same name are `XESSA2001`; cycles are errors. No implicit transitive re-export.
- **`@runtime` (CSS custom properties).** Emits `:root { --<prefix>-name: … }` plus conditional `:root`
  blocks and rewrites references to `var(--<prefix>-name)`. Runtime tokens are emitted **per consuming
  entry**, under that entry's prefix. In the first argument of `var()`, a runtime reference supplies
  the custom-property name: `color: var($accent, #333)` emits
  `color: var(--<prefix>-accent, #333)`. Native `var(--anything)` stays valid CSS. Promote a token
  from `@variables` to `@runtime` (or back) without touching reference sites.
- **`@use`.** Token-only by default. `@use "./group.cssx" styles` also merges that module's rules ahead of the importer's own, depth-first in authored order, each module once; merged rules keep the module's own `@setup prefix`. Namespacing: `@use "./theme.cssx" as theme styles`.
- **CSSX comments.** `//` line comments (at a line start or after whitespace) and `/* … */` block
  comments are recognized in source. Line comments end at the line break and are omitted from CSS;
  the formatter preserves comments.
- **`@group`.** Named, non-parametric declaration sets. A definition may compose another group with a
  nested `@group.<base> { overrides }`; the base's effective declarations expand first, followed by
  the composition overrides in authored order. Use-site blocks still take declarations only, and
  definitions emit nothing. Composition expands textually; safe, exact duplicates within one expanded
  use are pruned when no intervening declaration can affect that property's family. Cycles or depth
  beyond 64 are `XESSA2001` when expanded. See [ADR-0025](xessa/upstream/docs/decisions/ADR-0025-group-composition.md)
  and [ADR-0028](xessa/upstream/docs/decisions/ADR-0028-safe-group-deduplication.md).
- **`@keyframes` / `$keyframes`.** A top-level `@keyframes spin {}` stays native and registers `$keyframes.spin` for `animation-name: $keyframes.spin`. Keyframe names are **not** prefixed; keep them unique across merged modules. String-named or nested keyframes are native-only and unregistered.
- **Class maps and binds.** Authored `.contact-panel` → binding `contactPanel`; `.panel_head` → `panelHead`; `2col` → `_2col`; `default`/`delete` → `_default`/`_delete`; `.foo-bar` + `.fooBar` → `fooBar`, `fooBar_2` with one `XESSA4001` warning. Global classes (`:global(.external)`) are never exported. Consume bindings as named imports: `import * as i from "./css"` (or `./css/index.js`). Reserved words are prefixed: `switch` exports as `_switch`, so write `i._switch`.

### Diagnostics

`xessa check` runs the same compile and reports diagnostics without writing. Exit `0` = success (warnings allowed), `1` = compile/validation/write error, `2` = invocation/configuration error (unknown flag, invalid config, empty `include`, globs that match no source).

| Code        | Meaning                                                                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `XESSA1001` | Syntax/structure error: missing block, unknown or duplicate `@setup` key, invalid `@group` definition/use site.                                                        |
| `XESSA1002` | Missing semicolon on a declaration carrying a modifier or `$` reference.                                                                                               |
| `XESSA2001` | Import/token/config conflict: import/group cycle or ambiguous group, duplicate unqualified export, empty/duplicate `css-dir` item, runtime token in a group default/composition, or composition depth over 64. |
| `XESSA3001` | Unknown modifier or media alias, or an invalid alias expression (comma list / unsupported `not`/`only`).                                                               |
| `XESSA4001` | Class-map binding collision. Different emitted names for one authored name are **fatal**; camelCase adjustments/duplicates are warnings with `_2`/`_3` suffixes.        |
| `XESSA5001` | Output planning/write error: unsafe basename, traversal, duplicate destination across entries, inconsistent emit flags.                                                 |

## Xessa: component groups and collisions

Component groups meant to be portable across consuming pages must keep their tokens as **native CSS custom properties**, not `@runtime`:

- A group tokens sheet declares `@setup { module: true; }`, a native `:root { --ui-accent: …; }` block, and a native `@media (prefers-color-scheme: dark) { :root { … } }` block. Rules reference the fixed literal names: `var(--ui-accent)`.
- **Why not `@runtime`:** the consuming entry prefixes runtime properties, so a page-level build would rename `--ui-*` per page and break portability plus every TS/TSX `var(--ui-*)` string.
- Each group file declares `@setup { prefix: "<group>"; module: true; }` (or `emit-css: false` for a map-only emitter) so it emits no own CSS/map.
- A map-only emitter imports its rules and tokens with `styles`, sets `emit-css: false`, `map-dir: "."`, `map-name: "index.js"`, and exists only to export bindings.
- A page entry imports the group modules with `styles` and adds page-only rules: `@use "../../../components/acme/css/tokens.cssx" styles;` … This writes one merged page stylesheet plus one merged map.

**Collision rule (`XESSA4001`).** Within one merged build, one authored class name that emits different classes is fatal — a map cannot hold two bindings for one key. Pages that merge several prefixes must rename colliding keys. Do **not** silence this with `map-inherit: false` or by deleting styles: rename one side and compose the union explicitly at the use site.

```tsx
<div class={[m.pageShell, m.shell]}>
  <button class={[m.pageButton, m.button, m.cssButton]}>…</button>
</div>
```

Membership in the map follows the import graph: the page entry's map includes every style-imported module's bindings, so all three names come from the page's `./css` module. Cascade order is authored order — moving a rule earlier in the `@use` chain can silently lose an override.

## Yvee: client quick reference

```tsx
import { dom, frag, Page, route, State, Yvee } from "yvee";
import { HomeRoute } from "./pages/home/home.route";
import * as m from "./css";
import sharedcss from "./app.css";

const app = new Yvee({ history: true });
app.head({ css: sharedcss });          // <link> to the global stylesheet

@route("/")
class Indx extends Page {
  title = State("Home");               // reactive State readable in TSX
  override head() { return <meta name="generator" content="Yvee" />; }
  override body() { return "hello!"; } // or `import("./home.view")`
}
app.register(Indx, HomeRoute);         // every @route Page is registered here
app.Main((ctx) => <main class={[m.shell]}>{ctx}</main>);
export { app };
```

- `new Yvee({ history: true })` uses real paths; `Page` subclasses carry `@route("/path")`, registered with `app.register(...)`.
- `body()` may return markup or a dynamic `import()` of a view; a view may export `head({ page })` returning head content. Yvee merges the view head with `Page.head()` and renders it on the server; in the browser, page-specific `<link>` elements are attached on navigation and removed on cleanup. **Head ownership:** `Page#head()` is for static/structural content (title, description meta, stylesheet links); the view's `export const head` is for values that must update while the page is live, because it receives `{ page }` and can read reactive `State`. Pick one per page per tag — never duplicate the same tag in both.
- `app.Main(layout)` is the persistent shell, receiving page content as its argument (`ctx` here, `content` in the README).
- Client mount: `export default app.render()`; the returned renderer also carries `.app` for route introspection. SSR: `App.withStatus({ url })` → `{ html, status, reason? }`. Static export: `app.listPaths()` lists route paths (params use sample values).
- TSX setup: `"jsx": "react"`, `"jsxFactory": "dom"`, `"jsxFragmentFactory": "frag"`; `allowArbitraryExtensions` types the default-string CSS import; `allowJs` covers generated class maps.

## Yvee deep reference

Behavior pinned at **yvee 0.1.4** unless noted. Regions and client sockets are pinned at **0.1.7** (typed surface read from `dist/index.d.ts`). Probe the installed package before trusting an older pin.

### SSR

- `withStatus({ url })` → `{ html, status }`; registered pages 200, unknown paths 404, `error: 500` renders `FailurePage`.
- Missing render: `<body data-error="404">` + `<main role="status">Page not found: <path></main>` in the normal shell — no title/description/page CSS, shared favicon/app CSS/nav stay. The message strips query strings and trailing slashes and percent-encodes markup.
- `FailurePage`: status 500, `<body data-error="500">`, `<main role="alert">This page could not be loaded.</main>`, no page title/CSS.
- Head order per page is stable: favicon → app CSS → title → description → page CSS; each tag appears once.
- Abort: pre-aborted, same-tick, and next-microtask aborts reject with `DOMException` `AbortError`; a fresh render afterwards is complete and 200.
- `listPaths()` lists the registered page paths, matching the page entries of `listRoutes()`; the built bundle exposes the same inventory as `default.app.listPaths()` / `listRoutes()`.
- Head-link `./`/`../` hrefs resolve against `base` at emission in SSR and the client head writer (`/notes/` + `./static/favicon.svg` → `/notes/static/favicon.svg`; `../` from `/notes/` → `/static/logo.svg`). Absolute, protocol-relative, remote, fragment, empty and `data:` values pass through byte-identical, with only standard HTML attribute escaping.
- `withStatus` URL normalization is stable: `""`/`"?"`/relative paths render home or root-relative 200s, encoded traversal/`%00`/over-long paths → 404 without throwing. `normalizePath`/`toURL` are exported helpers.
- A client guard's `stop` during SSR **resolves** `{ status: 403, reason: "guard-stop", html: <built-in error page> }` — `<body data-error="403">` with `role="alert"` inside the app shell — instead of throwing. The SSR route propagates `withStatus`'s status/HTML directly.

### Guards

- Guard decisions are result objects: `void`/`{ kind: "allow" }`, `{ kind: "stop" }`, `{ kind: "redirect", to, replace?, returnTo? }`. `GuardContext` is `{ app, page, url, params, data, signal, server }` — there is **no `navigate()`**; guards decide, the router navigates. `server` is always populated by the runner (0.1.5): `true` for SSR/Bun, `false` for browser navigation, which is how a guard can allow the server render and enforce on the client.
- `requireGuard` defaults its fallback to `{ kind: "stop" }` and awaits predicate/fallback; `allGuards` is sequential and **short-circuits** on the first non-allow decision (`signal.throwIfAborted()` between guards); `whenGuard` skips its guard when the predicate is false; `paramsGuard` rejects a missing param without calling the validator; `createGuard` is a runtime forwarding wrapper.
- `app.use(...)` **appends** (runs in registration order) while the class `use` decorator **prepends** — the mirror of Rossa's prepending `app.use` (pinned at yvee 0.1.4).
- SSR: a redirect decision renders the target page 200; a `stop` resolves `{ status: 403, reason: "guard-stop" }` and the built-in error page. Client-side guard gating is the only client enforcement — SSR renders whatever its guards allow, so a private page needs a server-side data/API gate as well.

### Regions and dashboard shells

- Opt in with `Page.regions` plus `regionParam` (e.g. `"tab"`) and `defaultRegion`. A region switch rewrites only that query parameter — no page transition: the shell stays mounted and `regionContent` is replaced. `region` is a runtime-owned read-only id for tab state. `rememberRegion` reopens the last region on a later in-app navigation when the URL omits the parameter; explicit parameters and fresh document loads always win.
- `regionTree({ id: loader, level: regionLevel({ chrome, default, views }) })` flattens a level to the bare level id (its default view, rendered inside the chrome) plus one `<level>/<view>` id per view. `regionLevel` cannot nest inside `views` (type error); two levels are supported by design.
- Level metadata is readable in 0.1.7: `regionTree` records `{ defaultView, views }` under a private symbol and exports `regionLevelIds(regions)` / `defaultViewFor(regions, id)` — use them instead of hardcoding level ids.
- The chrome module renders the active child as `outlet` and must be stateless — the composite region re-renders on every inner change and the chrome's `cache` is the no-op store. Child views get the page's working `cache`.
- `keepAlive` is off by default; `true` retains the five most recently rendered regions, a number sets the bound. Regions read retained plain data with `cache.get()` / `cache.set()`; their DOM is rebuilt, so effects and subscriptions belong to `regionResources` (fresh per activation, disposed before the next region).
- Hooks and guards: `regionWillLeave({ from, to, url, params, data, signal })` runs before history/swap and a throw cancels the navigation (URL and view unchanged); `regionDidEnter({ region })` runs after a swap and **not** on the initial document load. `regionGuards[id]` run before import/render, before `regionWillLeave`, and before any history write — an in-page `stop` changes nothing, a `redirect` re-enters navigation, and a denied history move restores the previous URL. Unknown ids fall back to `defaultRegion` unless `strictRegions` is set (initial load → 404 page; in-app → denied, URL restored).
- A failed leaf import/render rolls back to the previous region and leaves the shell usable. Verified end-to-end at 0.1.7: default load, level chrome + parent-tab state, in-place leaf swap without reload, notice tones/auto-hide/dismiss, unsaved-draft navigation block, 375×667 overflow, and simulated leaf failure.
- `refreshOnRegionChange` re-runs `fetch` in the incoming region's scope and merges the result into `page.data`; the initial document load uses the normal `fetch` pass.

### Hydration and server data

- Module-level `State` identity is real: two renders of the same view bind the same `Stateful` objects, and a real SPA round-trip keeps counter/list values with zero `load` events; a full document reload re-evaluates the module and resets them.
- The server→client data path: `App.withStatus({ url, signal, data })` serializes `data` into `<script type="application/json" id="ssr">` and merges it into the page instance; the browser mount parses that bootstrap once and merges it into every `page.data`. `<`, `>`, `&`, U+2028 are `\u`-escaped; `undefined`/functions/cycles throw `TypeError`. Every SSR document ends its head with that payload script (built from `i ?? server.data ?? app.data` — `{}` when nothing is passed). The payload is **not** cleared on client navigation, so "data absent" cannot signal a return trip.
- The recommended consume-once pattern: the view reads `page.data` once per document with a module-level flag — server render and first browser render reconcile; later SPA renders use local defaults; a reload re-evaluates the module and reconciles a fresh payload. A malformed payload falls back to the local branch, never partial data. yvee 0.1.4 also ships a validated `BrowserStore` and `page.ssrData()` adoption.
- `hydrate` is a client mount option only: `render({ hydrate: true })` and `render({ hydrate: false })` return byte-identical server HTML (no marker in markup). `<body data-error="NNN">` appears when `status >= 400` and **survives hydration** (`document.body.dataset.error` after mount; normal 200 pages stay marker-free).

### JSX contracts

- Component props receive children as **rest args**: `function C(props: P, ...children: DOMContext[])` rendering `{children}`. `props.children` is silently empty in Yvee SSR — verified bug pattern, now a documented contract.
- `on={{ click: fn }}` is the event form; render `State` bare and mutate `.value`; guard `window`/`document` with `typeof` checks.
- Every optional DOM/JSX attribute is typed `?: T | undefined`, so conditional forwarding type-checks without normalization.

### Client sockets

- Client consumer (yvee 0.1.7): declare `@socketRoute("/path") class X extends SocketController {}` and pass it to `app.register(...)`; connect with `app.socket.load(path, { retry: { attempts, delay?, maxDelay? } })`. `state` is reactive (`"connecting" | "open" | "closed"`), `send()` queues FIFO until open and survives a retry reconnect (`sendJson()` drops unless open), and `onMessage(handler, { validate, onError })` parses JSON text with `parse`/`validation`/`handler` phases. No retries by default; attempts are a total budget and the close path reconnects (`delay` 250 ms doubling to `maxDelay` 30 s). `unload(path)` disposes that controller; app unmount closes all.

## Rossa: server quick reference

```ts
import { ctx, Methods, Rossa, route } from "rossa";
import App from "../client";           // built client bundle (has withStatus)
const ROSSA = new Rossa({
  clientPath: "./client",              // relative: resolved from the parent of dirPath
  dirPath: "./src",
});

@route("/")
class indx extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    const { html, status } = await App.withStatus({ url: req.url, signal: req.request.signal });
    return res.status(status).html(html);
  }
}

// Register after the HTML routes: Rossa matches in registration order and
// `:param` stops at `/`, so nested client assets need extra patterns.
@route("/:file")
@route("/:dir/:file")
@route("/:a/:b/:c")
class assets extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    if (req.isFile) return res.fileServer();
    return res.null(404);
  }
}
ROSSA.register(indx, assets);
export { ROSSA };
```

```ts
// serve.ts
ROSSA.serve({
  tls: { key: Bun.file(process.env.TLS_KEY!), cert: Bun.file(process.env.TLS_CERT!) },
});
```

- Controllers extend `Methods`, carry `@route(path)` (`:param` → `ctx.params`), and implement lowercase handlers (`get`, `post`, `put`, `patch`, `delete`, `head`, `options`, `event` for SSE).
- Responses come from `res`: `json`, `text`, `html`, `status`, `redirect`/`redirectExternal`, `null`, `file`, `fileServer`.
- The SSR route pattern above is the whole integration: one controller delegates HTML generation to Yvee — register one controller per page (or a generic pattern) that all share a `renderPage` helper.
- Static assets: the catch-all is registered last so exact HTML routes win; `req.isFile` + `res.fileServer()` serves `/index.js`, `/app.css`, and nested bundle files, while non-file paths return `404`. The asset catch-all is GET-only — HEAD on a static asset answers 404 unless an explicit `head()` is paired (rossa 0.1.5+ documents the `head()` pairing, and the built-in `staticFiles()` guard serves GET + HEAD).
- `ROSSA.serve(options)` starts Bun's server (default port 3000). Guards (`app.use`, `@use`), SSE, WebSockets (`@wss`), and MCP (`@mcp`) live in the deep reference below and the full docs.

## Rossa deep reference

Runtime-pinned facts. File transports are pinned at **rossa 0.1.6 / Bun 1.4.5**. Other sections carry their own pins; **B9** (see [Framework caveats](#framework-caveats)) is the only open transport defect.

### Methods dispatch

Pinned at **rossa 0.1.5**:

- Dispatch is slot-exact: `get`/`post`/`put`/`patch`/`delete`/`head` run only for their method, and `ctx.methods` lists the route's registered methods in `GET, POST, PUT, HEAD, DELETE, PATCH, OPTIONS` order (registration order, not source order). `event` is a pseudo-method: excluded from `ctx.methods`/`Allow`, selected only by GET + a qualifying `Accept: text/event-stream` (`q=0` disables it), and an EVENT request never falls back to `get()` (`ctx.method` is `"EVENT"`).
- Body parsing is app-side on every method: `req.json()`/`req.text()` work on PUT/PATCH/DELETE exactly as on POST; `Methods` performs no automatic parsing.
- HEAD requires an explicit `head()` handler: a GET-only route answers HEAD with **404** (empty body, no `Allow`, no `content-type`), while an explicit `head()` wins over `get()`. On the wire Bun strips the body but keeps `content-type`, `content-length` and custom headers, so "HEAD is a GET response without the body" prose is wrong. `app.test()` keeps the body (no socket; use `startServer` for wire assertions).
- OPTIONS is non-optional on the base class and always answered: 204 + `Allow`, built in registration order, so OPTIONS is never 404/405. A subclass `options()` override wins (200 JSON, no `Allow` unless it sets one).
- Unimplemented methods answer bare `res.null(404)` — empty body, no `Allow`, not 405, no JSON error shape.

### Static files and transports

Pinned at **rossa 0.1.6**:

- **Surface.** `res.file(BunFile | Uint8Array, meta?, extraHeaders?)` is the primitive. `res.fileServer()` is the `req.isFile` catch-all — GET-only, no GET→HEAD fallback. `staticFiles({ prefix, root, extensions, dev })` mounts a directory (GET + HEAD; prefix matching is path-segment-aware; `dev: true` skips the small-file cache). `RossaOptions.fileExtensions` extends the `req.isFile` gate app-wide. A missing `BunFile` answers the framework JSON envelope — `404` `application/json; charset=utf-8`, body `{"success":false,"error":"File Not Found"}` — on the direct and wire paths.
- **Default `req.isFile` set — 24 extensions**, matched on the last path segment, case-insensitive: `js css html htm mjs cjs jsx tsx xml xhtml jpg jpeg png gif webp avif bmp tiff svg txt ico woff woff2 json`. Media/binary types are **absent by design** (`mp4 mp3 webm ogg wav wasm pdf m4a`); suffix tricks (`a.css.map`, `a.webp2`) are not files, and a query suffix on the basename fails. Configure media with `fileExtensions: ["mp4", "webm"]` in the `Rossa` constructor — dotted and undotted forms both normalize, extend without replacing defaults — or per mount with `staticFiles({ extensions })` (a mount serves its own extensions while the app-wide catch-all still 404s them).
- **Small/large split at 51200 B.** `≤ 51200` → cached `Uint8Array` + weak ETag `W/"<Bun.hash hex>"` + `Cache-Control: public, max-age=900, must-revalidate` + `Accept-Ranges: none`; the cache entry is revalidated on every request by one `stat()` (mtime + size) and re-read on mismatch, so an edit is visible immediately, and `staticFiles({ root, dev: true })` bypasses the cache entirely. `If-None-Match` implements RFC 9110 matching (`*`, comma lists, weak comparison) on both paths and is checked before Range → 304 with validators and an empty body; `Range` is still ignored on this path → 200 full. `> 51200` → `res.file(BunFile)` with `Accept-Ranges: bytes`, size+mtime `ETag`, `Cache-Control: public, max-age=900, must-revalidate`, `Last-Modified`, re-read from disk each request, and 304 on a matching `If-None-Match`; `If-Modified-Since` is **not** evaluated on the static path (documented ETag-only short-circuit). Both paths take `Content-Type` from Bun's MIME db (`.mp4`→`video/mp4`, `.wav`→`audio/x-wav`, `.txt`→`text/plain;charset=utf-8`).
- **Range semantics** (BunFile ranges are always identity: `Content-Encoding` is removed from the 206, so `fetch`/`curl` read the raw slice cleanly). Unit matching is case-insensitive (`Bytes=0-0` → 206). `a-b` clamped to size, `a-` to end, `-n` = last *n* bytes (`-0` → 416, `n` > size clamps to the whole file, `-999999` is a full-body 206), `a > b`/`a ≥ size`/`abc`/`items=0-5`/`bytes=0 - 5` → 416; a 0-byte file answers 416 for **any** range and `200 CL 0` without one. 416 keeps the representation headers — `Content-Type`, `Accept-Ranges: bytes`, `Content-Range: bytes */<size>`, `Content-Length: 0` — plus caller headers. Multi-range is the documented single-range policy: `bytes=0-1,5-6` → 206 `bytes 0-1/<size>` (first *satisfiable* entry; an invalid head falls through to the next), 416 only when none is satisfiable; no `multipart/byteranges`, `Content-Type` unchanged.
- **`Uint8Array` bodies.** `Content-Length` defaults to the real buffer length; a supplied `meta.size` is honored only when it is a non-negative safe integer equal to it. Without `meta.ranges: true` they advertise `Accept-Ranges: none` and ignore `Range`; with it the full single-range matrix applies (`0-3` → 206 4 B, `-4` suffix, clamping, 416, first-entry multi-range).
- **`res.file()` validators (opt-in).** `meta.etag`/`meta.lastModified` emit `ETag`/`Last-Modified` and enable conditional GET: `If-None-Match` (`*`, lists, weak) → 304 with validators and no body, and it beats Range; `If-Modified-Since` honored when no ETag matches; a mismatching `If-None-Match` wins over IMS → 200. `If-Range` accepts an entity-tag (weak comparison) or an HTTP-date → 206 on a match, full 200 on a stale validator, ignored when no validators exist. Without `meta` no validators are emitted (source-compatible).
- **`Vary`.** Full file responses on an encoding-configured app carry `Vary: Accept-Encoding`, including negotiated-identity bodies and static 304s. 206/416 carry no `Vary` (their body never depends on `Accept-Encoding`) — correct. Residual (**B9**, low): a `res.file()` 304 built from `meta` validators omits it; callers who care can set `Vary` with `res.header()` (it survives into the 304).
- Wire notes: Bun rewrites `Content-Length`, adds `Content-Disposition: filename=…` to full-file responses, and auto-decompresses — assert semantics, not framing.

### Sessions

Pinned at **rossa 0.1.2+**:

- `session(auth, overrideConfig?)` takes the store **instance**; also accepts `{ auth, readonly }`, so a read-only mount needs no `loadHeader` override or store subclass.
- Per request the guard loads the session before downstream guards/handlers and persists after `next()` using the response `Headers`; the store's `saveSession`/`deleteSession` append the cookie. Writes are skipped when readonly; a non-empty session is saved only when `isModified`, and an emptied session is deleted.
- `ctx.session` is a proxy: write `ctx.session.foo = …` to mark it dirty. `ctx.session.data.foo = …` bypasses `isModified` and is **never persisted**; assigning an internal member throws.
- Defaults: name `session`, path `/`, HttpOnly, **Secure**, SameSite `Lax`, `COOKIE_LIFETIME`/`SESSION_LIFETIME` 31 days, `MAX_COOKIE_SIZE` 4093. Login sets a cookie with `Expires` derived from `COOKIE_LIFETIME`, not `Max-Age`; `Max-Age` appears only for numeric overrides and `removeCookie`.
- Replacing `ctx.session` (e.g. `context.session = auth.new()`) is **not persisted** — the guard keeps the instance it loaded. Rotate with `ctx.session.rotate()`, which deletes the old row and saves the new sid; the old cookie is then 401.
- `requireSession(validator?)` → 401 `{ success: false, error: "Authentication required" }` for absent/`!isFound`/`isNew` sessions or a false validator (sync or async).
- Stores must bind epoch-ms integers (SQLite cannot bind `Date`); `Column("json")` renders as `TEXT`. `session.reset`/`session.clear` and `csrf.issue` ship in 0.1.5.

### JWT

Pinned at **rossa 0.1.2+**:

- `JwtRefreshTokenStore` = optional `initialize()`, `save(token, expiresAt)`, `consume(token) → boolean`. `JWTAuthService.init()` awaits `initialize?.()`; `issue()` saves with `expiresAt = Date.now() + refreshValidity*86_400_000`; `consume()` claims. Single-use is the store's atomic claim (12 concurrent consumes → exactly one `true`).
- `JWTConfig`: `tokenValidity` minutes (default 15), `refreshValidity` days (default 7); positive fractions are accepted; `sign(payload, seconds)` overrides the lifetime per call; expiry compares against `floor(now/1000)`, so granularity is 1 s.
- 401 bodies: `jwtAuth` always `{"success":false,"error":"Unauthorized Access"}`; `jwtRefresh` always `{"success":false,"error":"Refresh Token Failed"}` plus an `error_code` of `invalid` / `expired` / `reused`. Guard errors are `application/json; charset=utf-8` **without** a wildcard `access-control-allow-origin` and **with** `WWW-Authenticate: Bearer` on every JWT 401; success JSON is `application/json;charset=utf-8`.
- `jwtAuth` accepts only `Bearer <token>` (case-insensitive scheme); `jwtRefresh` trims `x-refresh-token` and rejects missing/embedded-whitespace values before touching the store.
- With both guards on one route: `ctx.jwtData` keeps the **access** claims and refresh claims land on `ctx.data.jwtRefreshData`; refresh-first ordering validates the access token before consuming, so a 401 no longer burns the rotation. `jwtRotate` rotates both and exposes both claim sets. `deleteExpired(before)` is an optional store hook — absent, cleanup no-ops.

### WebSockets SSE and publish

- Upgrade: `req.isWSS` routes to `processWSS`; class-level `@use` guards run **pre-upgrade** on a normal `ctx` and their `ctx.data` becomes `contextData`. A guard can check `capacityTopics()`/`isTopicFull`/`findFullTopic` there and answer `503` before the handshake (0.1.3). Success constructs the controller and calls `server.upgrade(req, { data: { instance, contextData } })`; a rejecting guard answers as HTTP (401 + guard error body; Bun's client shows close 1006). Unknown WS paths are HTTP 404.
- `Websocket.onClose(code, reason)` (0.1.3) is the **lifecycle hook** Rossa calls on disconnect, before `manager.cleanup()`; `close()` remains a deprecated alias that still runs, and `terminate(code, reason)` is the explicit app-side close (default 1000).
- `drain()` fires after a `-1`-saturated outbound buffer falls back under Bun's threshold; `ws.send()` returns `-1` while saturated and the socket stays usable.
- `publish()` never echoes to the publisher: `sent` needs another subscriber, `dropped` is the normal "only me"/closed-peer result, `oversize` short-circuits on `maxPayloadSize`, and `backpressured` (Bun `-1`) is not deterministically reachable in-process — documented as the Bun-only origin. Defaults `{ maxClients: Infinity, maxPayloadSize: 65536 }`; `capacityTopics()` opts into the pre-upgrade `503`. Typed WS identity and `broadcast({ includeSelf })` ship in 0.1.5.
- Client side: see [Client sockets](#client-sockets) for the yvee 0.1.7 consumer.
- SSE routing is header-driven (`req.isEventStream`, `Accept: text/event-stream`) — an SSE-only route is 404 without it. `eStream` clamps the interval to ≥ 1000 ms and `retry` to ≥ 2000, emitting `retry`,`id`,`event`,`data`; `onCancel` fires and clears the interval on abort. Streams emit **no** `Content-Encoding` for `text/event-stream`, so frames decode under the default `accept-encoding`.

### Body and header limits

- `json()`, `urlencoded()`, and `multipart()` cap at `DEFAULT_MAX_SIZE` 1 MiB → 413; `urlencoded({maxSize})`/`multipart({maxSize})` override in both directions with the same error shape. `multipart()` preserves the uploaded `File.type`; `urlencoded()` stays lenient unless a strict option is passed.
- Bun, not Rossa, enforces header/URL size: an 8 KiB `Cookie`/URL is accepted; a 16 KiB cookie and 16/64 KiB URLs → 431 before routing. There is no automatic `validateUrl` on the catch-all, so a 414 requires mounting it (`validateUrl` rejects traversal markers in the decoded query; `sanitizePaths: false` opts out; over-length → 414).
- CRLF in path/query never reaches a response header (Bun/router reject or body-encode it); a CRLF/NUL value passed to `res.header()` is sanitized before assembly, so `errorHandler()` still answers and the connection stays usable.
- Static traversal escapes answer **403** (root-escape check), plain misses 404 — the status distinguishes "escape attempted".

### Security

- CSRF is a pure double-submit cookie check (`Origin`/`Referer`/`Sec-Fetch-Site` ignored, GET exempt); CSRF body double-submit + token minting ship in 0.1.5.
- `res.redirect(target)` is safe by default — off-origin targets answer `400 {"success":false,"error":"Invalid redirect target"}` with no `Location`, bare relatives are normalized (`dashboard` → `/dashboard`, `?q=1` → `/?q=1`), and CR/LF/NUL are stripped; deliberate absolute `http(s)` hops use `res.redirectExternal(url, status?)`; `res.redirectLocal` is an alias. No hostile probe produced a 500.
- `errorHandler` answers `text/plain` `Internal Server Error`, not JSON; no stack, message, or path leaks. `security()` defaults to exactly `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`; CSP/HSTS are opt-in. `ipFilter` and `rateLimit` read the peer from Bun's `server.requestIP` and ignore `x-forwarded-for` while a Bun server is present.
- `cookies(name)` is presence-only; `ctx.req.cookies` is a lenient `Map` — splits on the first `=` only, keeps quotes literally, keeps bare names as `name -> ""` and empty names as keys. `res.setCookie`/`clearCookie` ship in 0.1.5.
- `smartCache` caches only 200 GETs by full URL, bypasses on `cookie`/`authorization`/`range` and `no-store`/`no-cache`, and never caches 4xx/5xx.
- `staticFiles` prefix matching is path-segment-aware (`/assets/app.js` matches, `/assetsfoo.png` does not) and falls through to sibling routes.
- `app.use` **prepends**, so globally registered guards execute in reverse registration order. `createGuard` returns a factory — registering it directly fails every request ("guard factory not invoked"). `sendError` adds no wildcard `Access-Control-Allow-Origin` unless the error config supplies an explicit header.
- Route matching is strictly **first-registered**: literal paths must be registered before generic `:param` SSR patterns. OPTIONS is always answered by base `Methods.options()`; HEAD and unimplemented methods are 404; OPTIONS never is.

### MCP Streamable HTTP

Registration and guard/context behavior are documented for **rossa 0.1.7**. The transport details below remain pinned to the **0.1.6** probe; the 0.1.7 changelog focuses on MCP registration/context and sample organization.

- Register decorated controller classes only: `@mcp("/path", { origin })` plus `app.registerMCP(Controller)`; the variadic form accepts several classes. Controller instances, raw path/factory pairs and per-call options are no longer accepted by `registerMCP`; lower-level MCP factory helpers remain available. Each class owns its path and Origin policy. The path resolves under `basePath`, and registering the same path replaces the existing endpoint. An undecorated controller throws an MCP error.
- Each exchange creates a fresh controller and `McpServer`; `build(server, ctx)` runs once before SDK handling. `ctx` is the Rossa request context after global and class-level `@use(...)` guards, so callbacks can capture request-specific identity or tenant state. Class guards follow the normal route guard pipeline, including inherited guards without sharing policy between sibling controllers. Keep shared services such as database adapters outside the controller instance. `serverInfo` is `{ name: <controller class>, version: "0.0.0" }`.
- Transport (probed at 0.1.6): POST-only and stateless (no `Mcp-Session-Id` is issued). Responses are one `text/event-stream` `event: message` frame with `cache-control: no-cache, no-transform`, `connection: keep-alive`, `x-accel-buffering: no` and no `Content-Encoding`; notifications answer 202 with an empty body. GET answers 405 with `allow: POST` (`EVENT` slot inert on MCP mounts), and DELETE is the same 405. PUT/PATCH/OPTIONS/HEAD are empty 404s with no `Allow` (unlike `Methods` routes). Gates: 406 unless `Accept` includes both `application/json` and `text/event-stream`; 415 unless the POST `Content-Type` is JSON; 400 for malformed JSON or a non-JSON-RPC body.
- Origin (0.1.5 matrix): no `Origin` header always passes (even with an allowlist); exact origins match scheme+host+**port**; hostname-only entries match either scheme and any port but not subdomains; `https://*` allows any https origin and rejects http, `http://*` is the inverse, and non-web wildcards keep the SDK hostname-pattern path. Omitting `origin` disables validation; configure it on `@mcp`, since registration no longer accepts per-call overrides. Rejection is 403 `application/json` with JSON-RPC `-32000 Invalid Origin: <host>`. Global guards run before class guards, Origin validation and method dispatch.
- Protocol (SDK 2.4.0 probe): `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05` and `2024-10-07` are echoed; anything else (including `2026-07-28`) is answered as `2025-11-25`. `tools/list`, `tools/call` (including `structuredContent`), `resources/list|read`, `prompts/list|get` and `ping` validate against the SDK schemas; missing tool arguments and throwing handlers are in-band `isError` results, while unknown tool/prompt/resource → `-32602` and unknown methods → `-32601`.
- Remaining SDK differences: GET is not an SSE server-to-client stream; DELETE does not terminate a session; PUT/PATCH/OPTIONS/HEAD are bare 404s; modern-era protocol versions downgrade instead of echoing. `build` receives Rossa `ctx`, not the SDK's `McpRequestContext`; use the lower-level factory API when that SDK context is needed. The modern-era MCP `_meta` path remains unverified on this mount.

### SQLite persistence

Rossa's DB helpers (`createSqliteDatabase`, `DbRepository`, `DbSchema`) are the persistence layer:

- Open with WAL, `synchronous` NORMAL, a busy timeout, and foreign keys; one database file per data slice under an app data directory, shared by related stores.
- WAL allows readers while a writer commits, but SQLite still has one writer at a time. `NORMAL` protects against corruption but recent commits can be lost on power failure; `FULL` or `EXTRA` provides stronger durability (`EXTRA` is equivalent to `FULL` in WAL mode). Keep WAL files on a local filesystem, not a network share.
- `sqliteWalCheckpoint()` defaults to `PASSIVE` and returns `{ busy, log, checkpointed }` page counts. `PASSIVE` makes best-effort progress; long-running readers can prevent `FULL`, `RESTART` or `TRUNCATE` from finishing. Set `busyTimeoutMs` to control waits on locks.
- `DbSchema` + `DbRepository` + a lazy `#ensure()` that opens `Bun.SQL({ adapter: "sqlite", filename })`; every open/mount calls `repo.create()` (`CREATE TABLE IF NOT EXISTS`, plus declared `indices`). `-shm`/`-wal` sidecars are expected WAL artefacts.
- Reads/writes go through the repository (`findMany({ where, orderBy, limit })`), not ad-hoc SQL. Prefer `createSqliteDatabase()` so the recommended PRAGMAs are applied.
- **No migration tooling:** schema arrival is `CREATE TABLE IF NOT EXISTS` at init; an existing table is never altered. A column change needs a hand-written migration.
- Stores must bind epoch-ms integers, never `Date`. `sqliteIntegrityCheck`, `sqliteWalCheckpoint` and `configureSqlite` overrides are pinned on file databases.
- Write-ahead persistence pattern: persist each accepted write **before** echoing/broadcasting it, then replay stored rows oldest → newest as individual frames on connect, keeping live frames a distinct type.

### Schema validation

Rossa exports a focused Zod-like `z` namespace for typed request validation. Use `.parse()` when invalid data should throw and `.safeParse()` to inspect structured issues; `z.coerce` handles query/form strings. Pass schemas to `json()`, `validateQuery()` or `validateForm()` to populate validated context values. Schemas also expose `toJSONSchema()` and implement Standard Schema, including for MCP tool input schemas. This is not the full Zod API; see the [schema guide](rossa/upstream/doc/schema.md).

### Runtime corrections

Where installed behavior differs from docs/earlier types:

- `json(schema)` parses onto `ctx.body` **and** the legacy `ctx.req._json`; `keys([...])` populates `ctx.body` (keeps extra keys, rejects arrays and missing keys by name).
- `createGuard` per-call `overrideConfig` wins for `code` and `message`; factory headers still merge.
- `sendError` no longer adds `Access-Control-Allow-Origin: *`: guard rejections carry no wildcard grant unless the error config supplies an explicit header.
- `errorHandler` is plain text; `security()` defaults are exactly the three headers listed above.
- `ipFilter`/`rateLimit` use Bun's `server.requestIP`, not forwarded headers.
- OPTIONS always answered by base `Methods.options()` (204 + `Allow`); HEAD requires an explicit `head()`; unimplemented methods are bare 404s, never 405.

## Framework caveats

Known framework behavior that affects usage at these pins; re-probe after upgrading.

- **rossa 0.1.6 — B9 (low, open).** A `res.file()` 304 built from `meta` validators omits the `Vary: Accept-Encoding` its 200 emits. Workaround: set `Vary` with `res.header()` before answering — it survives into the 304.
- **@xyrah/oven 0.0.2 (last behavior probe) — module-scope CSS binding.** A module-scope CSS default-import binding used outside `head()` crashed the HTML build (Bun's in-process import saw the CSS default as `{}`). Oven 0.0.4 retains file as its default CSS loader, but this behavior has not been re-probed at 0.0.4; keep the CSS href expression inside `Page#head()`.
- **yvee 0.1.4 — `props.children`.** Children arrive as rest args, never on `props.children` (silently empty in SSR). Take `...children: DOMContext[]`.

## Where the full docs live

The suite keeps the upstream documentation in this repository, mirroring the source checkouts:

- [Xessa documentation](xessa/README.md) — language tour, specification, configuration, grammar, cascade, decisions and package READMEs.
- [Yvee documentation](yvee/README.md) — getting started, state, scopes, routing, rendering, data and production notes.
- [Rossa documentation](rossa/README.md) — feature reference, schema validation, guards, WebSockets, sessions and JWT, SQL and runnable examples.

For a pinned install, the packaged docs remain authoritative: `node_modules/yvee/README.md`, `node_modules/rossa/README.md`, `node_modules/@xessa/compiler/README.md` + `dist/*.d.ts`, `node_modules/@xessa/cli/README.md` and `node_modules/@xyrah/oven/README.md`.

Caveats: `node_modules` can be wiped and reinstalled, so trust `package.json` for versions. The upstream Yvee and Rossa READMEs link `docs/` and `doc/` folders that are not shipped in the installed packages; use the copies in this repository for those. Runtime probing wins wherever docs and observed behavior disagree.
