# Rossa

Rossa is the **server layer** of the XYRAH suite: a Bun HTTP framework with
decorator-based routing, request guards, a response/context API, SSE and
WebSocket routes, authentication building blocks, static-file serving and a
small SQL repository layer. It runs on Bun only.

- **Current package:** `rossa@0.1.7`.
- **Entry point:** the published package ships bundled JavaScript and TypeScript
  declarations under `dist/`; import the public API from `rossa`.

## Install

```sh
bun add rossa
```

## Core concepts

- **Create and serve.** `new Rossa(options)` accepts `basePath`, `clientPath`,
  `dirPath`, `fileExtensions`, `logError` and response `Encoding`.
  `app.serve()` starts Bun's server (port 3000 by default); `app.test()`
  runs a `Request` through the same pipeline without binding a socket.
- **Controllers.** Extend `Methods`, decorate the class with `@route("/path")`,
  and implement lowercase handlers (`get`, `post`, `put`, `patch`, `delete`,
  `head`, `options`, plus `event` for SSE). `:param` segments arrive on
  `ctx.params`; `res` builds the response.
- **Responses.** `res.json`, `text`, `html`, `status`, `redirect`,
  `redirectExternal`, `redirectLocal`, `null`, `file`, `fileServer` and the SSE
  helpers. Dispatch is slot-exact: no automatic GET→HEAD fallback, and
  unimplemented methods answer 404 rather than 405.
- **Guards.** `app.use(...)` registers application-wide guards (and prepends,
  so later registrations run earlier); `@use(...)` scopes a guard to a class or
  method. The package exports guard factories for auth, JWT, sessions, CORS,
  CSRF, rate limiting, body validation, static files, security headers and
  more. A guard factory must be invoked before registration.
- **Static files.** `req.isFile` recognizes 24 common web extensions by
  default; media and binary types (`.mp4`, `.webm`, `.pdf`, `.wasm`, …) are
  deliberately absent until added through `fileExtensions` or a
  `staticFiles({ prefix, root, extensions })` mount. `res.fileServer()` is the
  GET-only catch-all.
- **SSE and WebSockets.** `event` handles `Accept: text/event-stream` requests;
  `@wss` controllers handle upgrades and topic publish. Class-level guards run
  before the WebSocket handshake.
- **Sessions and JWT.** `session(auth, options?)` persists after `next()`;
  `requireSession()` gates routes. JWT guards expose refresh claims and reject
  with `invalid`, `expired` or `reused` error codes.
- **Validation.** The `z` namespace provides typed parsing, coercion, and JSON
  Schema output. It integrates with request validation guards and MCP tool
  input schemas; it is a focused Zod-like API, not the full Zod package.
- **SQL and MCP.** `createSqliteDatabase`, `DbRepository` and `DbSchema` provide
  SQLite persistence without migration tooling. `registerMCP` mounts decorated
  `McpController` classes; class guards and request context reach
  `build(server, ctx)`, while `@mcp(path, { origin })` configures the endpoint.

## Where Rossa fits

Rossa serves the Yvee app: a controller awaits
`App.withStatus({ url, signal })` on the built client and returns
`res.status(status).html(html)`. A separate catch-all serves the bundle's
assets. Registration order is routing order, so exact HTML routes come first.
The served app's build and CSS contracts are in the fullstack guide:

- [Rossa: server quick reference](../fullstack-guide.md#rossa-server-quick-reference)
- [Rossa deep reference](../fullstack-guide.md#rossa-deep-reference)
- [Getting started](../fullstack-guide.md#getting-started)

The fullstack guide records runtime-verified behavior with its probe version,
including redirect safety, HEAD and OPTIONS dispatch, static-file ranges and
validators, session persistence and MCP protocol handling. It also documents
the Rossa 0.1.7 MCP controller contract. Where upstream prose is older than the
installed runtime, use the guide's explicitly pinned description.

## Documentation

| Document | What it covers |
| --- | --- |
| [Upstream README](upstream/README.md) | Install, create a server, routes, guards, static files, WebSockets, auth |
| [Feature reference](upstream/doc/features.md) | The complete feature reference |
| [Guards](upstream/doc/guards.md) | Guard behavior, factories and examples |
| [Schema validation](upstream/doc/schema.md) | `z` builders, parsing, coercion and JSON Schema |
| [WebSockets](upstream/doc/websockets.md) | WS controllers, topics and publish |
| [Session auth](upstream/doc/session-auth.md) | Session stores, cookies and login flow |
| [Database](upstream/doc/db.md) | SQLite helpers, repositories and dialects |
| [Field scopes](upstream/doc/field-scopes.md) | Typed fields and shared scopes |
| [Scopes](upstream/doc/scopes.md) | Scope overview |
| [Routing style](upstream/doc/routing-style.md) | Routing conventions |
| [Dialect guide](upstream/src/db/dialects/README.md) | Adding a database dialect |
| [WebSocket examples](upstream/examples/wss/README.md) | Group chat, direct message and bot controllers |

Runnable examples are copied with their sources and READMEs:

- [Guards](upstream/examples/guards/README.md)
- [Guard layers](upstream/examples/guard-layers/README.md)
- [Login (session and JWT)](upstream/examples/login/README.md)
- [MCP](upstream/examples/mcp/README.md)
- [WebSocket direct message](upstream/examples/ws-direct-message/README.md)
- [WebSocket group chat](upstream/examples/ws-group-chat/README.md)

The mirrored docs and examples come from the rossa 0.1.7 checkout. Links to
test fixtures and other source-only files point at the canonical
[rossa repository](https://github.com/MARKjotep/rossa).
