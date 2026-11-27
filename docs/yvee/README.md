# Yvee

Yvee is the **client layer** of the XYRAH suite: a TypeScript UI framework with
reactive state, a TSX renderer, client-side routing with guards, server-side
rendering, and browser storage and network helpers. It ships as one
dependency-free package, `yvee@0.1.7`.

Yvee has no CLI or bundler plugin of its own. A consuming bundler — typically
`@xyrah/oven` in this suite — compiles the TypeScript/TSX and bundles Yvee's
browser code. The same app object also renders HTML on the server for Rossa to
serve.

## Install

```sh
bun add yvee
```

For local development, `bun link` the Yvee checkout into the consuming project
and rebuild after source changes.

## TypeScript and TSX setup

Yvee supports the automatic JSX runtime (recommended) and the classic factory
form.

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "yvee",
    "moduleResolution": "bundler",
    "module": "esnext",
    "target": "esnext",
    "strict": true
  }
}
```

The classic form (`"jsx": "react"`, `"jsxFactory": "dom"`,
`"jsxFragmentFactory": "frag"`) remains supported; the fullstack guide uses it
because its reference app does. The package exposes `yvee`,
`yvee/jsx-runtime` and `yvee/jsx-dev-runtime` through its `exports` map. Source
folders are not stable package subpaths.

## Core concepts

- **`State`** is a reactive value rendered bare in TSX and mutated through
  `.value`. `RecState`, `SetState` and `Derived` cover records, sets and derived
  values; batching and `flush()` control update timing.
- **Pages and routes.** A page is a class decorated with `@route("/path")` and
  registered on a `Yvee` instance. `Page#head()` owns static head content;
  `body()` returns markup or a dynamic `import()` of a view.
- **`app.Main(layout)`** is the persistent shell. `app.render()` mounts in the
  browser; `App.withStatus({ url, signal })` returns `{ html, status }` for SSR.
- **Head ownership.** Put a given tag in either `Page#head()` or the view's
  exported `head`, never both. View head content can read reactive state;
  `Page#head()` is for static/structural tags.
- **Guards** return decisions (`allow`, `stop`, `redirect`) rather than
  navigating themselves. `GuardContext` includes a `server` flag so the same
  guard can allow SSR and enforce in the browser. Client gating is not a
  substitute for server-side authorization.
- **Server data** is serialized into a `<script type="application/json"
  id="ssr">` payload by `withStatus({ data })` and adopted by the browser
  mount. Components receive children as **rest arguments**, never
  `props.children`.
- **Browser data and sockets.** IndexedDB, validated JSON requests, event
  streams and typed `@socketRoute` controllers are part of the package.

## Where Yvee fits

Yvee renders both the browser app and the SSR HTML that Rossa serves. The
integration details — the app entry, the browser entry, head/CSS linking, SSR
delegation and the build step — are in the fullstack guide:

- [Yvee: client quick reference](../fullstack-guide.md#yvee-client-quick-reference)
- [Yvee deep reference](../fullstack-guide.md#yvee-deep-reference)
- [Getting started](../fullstack-guide.md#getting-started)

## Documentation

| Document | What it covers |
| --- | --- |
| [Upstream README](upstream/README.md) | Install, TSX setup, quick start, component authoring |
| [Getting started](upstream/docs/getting-started.md) | Package structure and the smallest routed app |
| [State](upstream/docs/state.md) | Reactive values, derived state, batching, hooks and resource ownership |
| [Scopes](upstream/docs/scopes.md) | Shared application objects and field injection |
| [Routing](upstream/docs/routing.md) | Pages, parameters, guards, error pages and SPA focus |
| [Rendering](upstream/docs/rendering.md) | TSX and DOM, document head, SSR, static HTML, trust and CSP |
| [Data](upstream/docs/data.md) | Browser storage, IndexedDB, JSON requests, WebSockets, event streams |
| [API reference](upstream/docs/api-reference.md) | Every public export, signatures and deprecation notes |
| [Guard design](upstream/docs/guard-design.md) | Proposed leave guards and the current guard boundary |
| [Production notes](upstream/PRODUCTION.md) | Deployment and production considerations |
| [Yvee.md](upstream/Yvee.md) | Documentation index carried over from the source repository |

Additional material copied to keep its links working: the
[authentication example](upstream/examples/README.md), the
[Bun SSR/client demo](upstream/test/yvee-bun/README.md) and the
[IndexedDB guide](upstream/src/core/indexeddb/README.md).

The mirrored docs come from the yvee 0.1.7 checkout. Links to browser tests and
other source-only files point at the canonical
[yvee repository](https://github.com/MARKjotep/yvee).
