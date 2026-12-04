# XYRAH

**XYRAH** is a fullstack TypeScript suite for [Bun](https://bun.sh): a CSS-first
stylesheet language, a client UI framework with SSR, a Bun HTTP server, and a
bundler that ties the browser build together.

> **Renamed:** XYRAH was formerly known as ohmyqt; packages formerly under the
> `@ohmyqt` scope publish as `@xyrah`.

The suite is designed to be used as one stack. Xessa compiles `.cssx` sources to
plain CSS plus typed class maps at build time; Yvee renders pages, routes and
reactive state in the browser and on the server; Rossa serves the routes, the
SSR HTML and the generated assets. `@xyrah/oven` produces the browser bundle
that Rossa serves.

Start with the **[fullstack guide](docs/fullstack-guide.md)** — a
version-pinned, end-to-end reference covering setup, the Xessa language, the
Yvee client API, the Rossa server API and the integration contracts. Each
framework also has a documentation home in this repository.

## Packages

| Package | Role | Version | How it is consumed |
| --- | --- | --- | --- |
| [`@xessa/compiler`](docs/xessa/README.md) | Pure-TypeScript `.cssx` compiler: CSS, JS class map, optional `.d.ts` and source maps | 0.1.7* | `bun add -d @xessa/compiler` (programmatic API) |
| [`@xessa/cli`](docs/xessa/README.md) | `xessa build`, `check`, `watch`, `clean` and `format` | 0.1.7* | `bun add -d @xessa/cli`; run with `bunx xessa` |
| [`yvee`](docs/yvee/README.md) | Client UI: reactive `State`, TSX renderer, `@route` pages, guards, SSR and static export | 0.1.7 | `bun add yvee` |
| [`rossa`](docs/rossa/README.md) | Bun HTTP server: `@route` controllers, guards, SSE, WebSockets, auth, SQL and MCP | 0.1.7 | `bun add rossa` |
| [`@xyrah/oven`](packages/oven/README.md) | Bundler over `Bun.build` (`Oven`, `Roll`, `Cmd`) | 0.0.6 | `bun add -d @xyrah/oven` |
| [`@xyrah/u`](packages/u/README.md) | Small shared helpers: async, crypto, dates, formatters, guards, HTTP, logging, math and transformers | 0.0.2 | Optional; usually a local `link:` dependency |

Versions are from the linked package metadata (2026-12-02). *Xessa 0.1.7 is
prepared in the local source checkout and is not published; 0.1.5 is the latest
published version of both packages. The Xessa repository root is private at
0.1.1. See the [Xessa docs](docs/xessa/README.md) for install commands and the
language/API updates in the source checkout.

Requirements: **Bun** (the stack runs TypeScript directly; the guide was
verified on Bun 1.4.5). Oven requires Bun 1.4.0 or newer.

## How the pieces fit

```text
  .cssx sources
       │  xessa build
       ▼
  .css stylesheet  +  JS class map
       │                     │
       │ <link> in Page#head │ import * as m from "./css"
       ▼                     ▼
  ┌───────────── Yvee app (TSX, State, @route) ─────────────┐
  │  server render: App.withStatus({ url }) → { html,       │
  │  status }                                               │
  └──────────────────────────┬──────────────────────────────┘
                             │ oven bundles the browser entry
                             ▼
                     client bundle (JS + CSS)
                             │
                             ▼
  ┌──────────────────── Rossa server ───────────────────────┐
  │  @route controllers → res.html(ssrHtml), res.json(...)  │
  │  asset catch-all → res.fileServer()                     │
  └─────────────────────────────────────────────────────────┘
```

Three integration rules matter more than the diagram:

- **CSS is a build artifact.** The route imports its emitted `.css` as a
  default string and uses it in `Page#head()`; views import only the generated
  class map. Never use bare side-effect CSS imports.
- **SSR is a function call.** A Rossa controller awaits
  `App.withStatus({ url, signal })` on the built client and returns the HTML and
  status. There is no separate SSR server.
- **Registration order is routing order.** Rossa matches first-registered, so
  exact HTML routes go before the `:param` asset catch-all.

The fullstack guide records runtime-verified behavior and version pins; where
upstream prose and observed behavior disagree, runtime wins and the guide says
so.

## Quick start

```sh
bun add yvee rossa @xyrah/oven
bun add -d @xessa/cli @xessa/compiler
bunx xessa check
bunx xessa build
```

Then follow [Getting started](docs/fullstack-guide.md#getting-started) in the
fullstack guide: dependencies and `tsconfig`, a `.cssx` entry, the Yvee app and
browser entry, the Rossa server, the CSS import contract, and the build/run
commands.

## Documentation

| Document | What it covers |
| --- | --- |
| [Fullstack guide](docs/fullstack-guide.md) | The whole stack in one portable reference: setup, language/API facts and pinned runtime behavior |
| [Xessa docs](docs/xessa/README.md) | `.cssx` language, compiler API, CLI, configuration, specification and architecture decisions |
| [Yvee docs](docs/yvee/README.md) | State, scopes, routing, rendering, SSR, browser data, sockets and production notes |
| [Rossa docs](docs/rossa/README.md) | Routing, guards, responses, static files, SSE, WebSockets, sessions, JWT, SQL and examples |

Each framework folder contains a curated `README.md` plus an `upstream/`
directory that mirrors the authoritative source documentation. Relative links
inside those copies resolve within this repository; links to example projects
and test fixtures point at the canonical upstream repositories.

## Repository layout

```text
README.md                  suite front page
LICENSE                    MIT
package.json               workspace root (packages/*)
docs/
  fullstack-guide.md       the integrated stack reference
  xessa/
    README.md              curated Xessa overview
    upstream/              Xessa README, SPECIFICATION.md, docs/, package READMEs
  yvee/
    README.md              curated Yvee overview
    upstream/              Yvee README, docs/, production notes, module READMEs
  rossa/
    README.md              curated Rossa overview
    upstream/              Rossa README, doc/, runnable examples
packages/
  oven/                    @xyrah/oven source, dist, types and README
  u/                       @xyrah/u source, dist and types
```

This repository is documentation-first. The framework sources live in their own
repositories: [xessa](https://github.com/MARKjotep/xessa),
[yvee](https://github.com/MARKjotep/yvee) and
[rossa](https://github.com/MARKjotep/rossa). The shared
[XYRAH](https://github.com/MARKjotep/xyrah) packages are maintained here as Bun
workspaces under `packages/`; run `bun install` at the root to link them.

## License

MIT. See [LICENSE](LICENSE). The upstream documentation copied under
`docs/*/upstream/` retains its original MIT license files and copyright
notices.
