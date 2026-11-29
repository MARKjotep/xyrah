# Xessa

Xessa is the **build-time CSS layer** of the XYRAH suite: a CSS-first,
property-centric stylesheet language that compiles `.cssx` sources to ordinary
CSS plus a static JavaScript class map (and, optionally, TypeScript
declarations and source maps). It has no browser runtime and no framework
dependency.

- **Current source packages:** `@xessa/compiler` and `@xessa/cli` 0.1.7, prepared locally but not
  published. **Latest published:** 0.1.5 for both packages.
- **Language version:** v0.1 — implementation complete; the normative
  definition is [SPECIFICATION.md](upstream/SPECIFICATION.md).
- **Repository root:** private at 0.1.1 (npm rejected the unscoped `xessa`
  name); the published units are the compiler and CLI packages.
- **VS Code extension:** version 0.1.4, prepared as a local VSIX; not on the
  Marketplace yet.

## Install and run

```sh
bun add -d @xessa/cli@0.1.5 @xessa/compiler@0.1.5
bunx xessa check    # diagnostics for every entry, never writes
bunx xessa build    # compile .cssx entries
bunx xessa watch    # rebuild affected entries on change
bunx xessa clean    # delete manifest-owned, unmodified outputs
bunx xessa format   # format sources (--check to verify only)
```

`@xessa/compiler` is the programmatic API; `@xessa/cli` is the command-line
driver. The compiler is pure TypeScript with zero runtime dependencies.
The command installs the latest published release; to use the unreleased 0.1.7
checkout, link `../xessa/packages/compiler` and `../xessa/packages/cli` instead.

## Core concepts

- **`@setup`** controls one stylesheet's output: `prefix`, `css-dir`,
  `css-name`, `map-dir`, `map-name`, `emit-css`, `emit-map`, `map-types`,
  `source-map`, `minify` and related flags. Precedence is defaults < project
  config < file `@setup` < explicit CLI flags.
- **Inline media variants** keep responsive and themed values beside the base
  declaration: `padding: 8px @sm 12px @xl 20px`,
  `background: white @dark #181818`. Custom aliases are declared in
  `@media-types` in the file that uses them.
- **`@variables` vs `@runtime`**: build-time `$tokens` are inlined; `@runtime`
  emits CSS custom properties under the entry's prefix. A runtime token used as
  the first argument of `var()` supplies the custom-property name. Portable
  component groups keep tokens as native `:root`/dark-media custom properties
  instead of `@runtime`.
- **Modules and groups**: `@use "./file.cssx" styles` merges rules; `@group`
  defines reusable declaration sets, and definitions may compose another group
  with a nested `@group.<base> { overrides }`. Safe exact duplicate declarations
  may be pruned during one group expansion; `module: true` makes an imported
  module suppress its own artifacts.
- **Class maps** are ESM modules with one `export const` per local class, in
  first-appearance order. Authored `.contact-panel` becomes `contactPanel`;
  reserved words are prefixed (`_switch`). Import the map, never hand-write
  class strings.
- **No side-effect CSS imports.** The route imports the emitted `.css` as a
  default string and links it in `Page#head()`; views import only the class
  map. A class-map collision (`XESSA4001`) is fatal because one map cannot hold
  two bindings for one key.

## Where Xessa fits

Xessa is consumed by Yvee views and linked from Yvee page heads. The integrated
workflow — page entry placement, the CSS import contract, component groups and
the collision rule — is in the fullstack guide:

- [Xessa: CSS language reference](../fullstack-guide.md#xessa-css-language-reference)
- [Xessa: component groups and collisions](../fullstack-guide.md#xessa-component-groups-and-collisions)
- [Getting started](../fullstack-guide.md#getting-started)

## Documentation

Curated entry points, then the full mirrored source documentation:

| Document | What it covers |
| --- | --- |
| [Upstream README](upstream/README.md) | Project overview, npm layout, canonical example and audience map |
| [Usage](upstream/docs/usage.md) | Language tour, outputs, editor and theming |
| [Configuration](upstream/docs/configuration.md) | Every `@setup` and `xessa.config.json` key |
| [Grammar](upstream/docs/grammar.md) | Syntax and language rules |
| [Cascade](upstream/docs/cascade.md) | Output ordering and precedence |
| [Compatibility](upstream/docs/compatibility.md) | Browser and tooling compatibility |
| [Known limitations](upstream/docs/known-limitations.md) | Deliberate v0.1 boundaries |
| [Performance](upstream/docs/performance.md) | Compiler performance notes |
| [Release](upstream/docs/release.md) | Release gate and publishing |
| [Specification](upstream/SPECIFICATION.md) | Normative language and compiler definition |
| [Compiler API](upstream/packages/compiler/README.md) | `compile` API, `CompileResult` and diagnostics |
| [CLI](upstream/packages/cli/README.md) | Commands, flags, config, outputs and exit codes |
| [VS Code extension](upstream/packages/vscode/README.md) | Editor features and settings |

Architecture decisions are in
[`upstream/docs/decisions/`](upstream/docs/decisions/). The mirrored docs are
copied from the Xessa source checkout; links to example projects and browser
test fixtures point at the canonical
[xessa repository](https://github.com/MARKjotep/xessa).
