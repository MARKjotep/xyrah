# XYRAH framework regression baseline (`tests/`)

Stack-behavior test suites copied from the Server-Client app repo so that
bumping `rossa`, `yvee` or `@xessa/*` can be re-checked against the exact
behavior the app was built and verified against.

- **Purpose:** regression baseline for framework version bumps. Each file pins
  framework API/transport/contract behavior (not app product features), so a
  version bump should re-run the relevant group and diff the results.
- **Source:** the Server-Client app repo's `tests/` directory
  at commit `52c8d8904dfe3ed8626c8cec70b667d7e2cb6518` (2026-11-27 15:53 +0800).
- **Copied:** 2026-11-27. 94 suites (91 `bun test` files + 3 Playwright
  `.e2e.ts` specs) + 18 support files + inventory + Playwright config.
- **Canonical map:** [`TESTING-INVENTORY.md`](TESTING-INVENTORY.md) (source
  inventory with a provenance header). Every copied suite traces to a row
  there.

Only import-path / scope / JSX-runtime fixes were made on copy. **No assertion
was weakened, skipped or rewritten.**

## Versions this baseline ran against

| Package | Linked here | App-repo inventory measured on |
| --- | --- | --- |
| `rossa` | 0.1.6 (`link:../rossa`) | 0.1.6 |
| `yvee` | 0.1.7 (`link:../yvee`) | 0.1.6 |
| `@xessa/compiler` | 0.1.2 (`link:../xessa/packages/compiler`) | 0.1.1 |
| `@xessa/cli` | 0.1.2 (`link:../xessa/packages/cli`) | 0.1.1 |
| `@modelcontextprotocol/core` | 2.4.0 (`link:../rossa/node_modules/...`) | 2.4.0 (rossa dep) |
| Bun | 1.4.5 | 1.4.5 |

## How to run

Dependencies are plain `link:` devDependencies in the workspace root, so the
suites run against the sibling checkouts without publishing anything:

```sh
cd /path/to/xyrah
bun install                    # links rossa / yvee / @xessa/* into node_modules
bun test tests/methods tests/features/file-range.test.ts tests/features/xessa-compiler.test.ts
```

The **runnable-now** set (67 files, 803 tests) in one command:

```sh
bun test \
  tests/methods tests/jwt tests/session tests/mcp \
  tests/guards/{auth-credentials,body-parsing,csrf-cors,custom-ordering,deny-ip-header,jwt-auth,logging,rate-limit-timeout,security-errors,serve,validation-sanitize}.test.ts \
  tests/security/{cookie-audit,csrf-matrix,error-leakage,header-injection,open-redirect,oversized,rate-limit-login,redirect-contract}.test.ts \
  tests/ws/{chat,context-data,echo-lifecycle,limits,presence-history,publish-status,sse,upgrade}.test.ts \
  tests/features/{file-range,file-server,guards,jwt,responses,rossa-013,rossa-014-sqlite,session,startup,websocket-013,xessa-compiler,xessa-project,yvee-hydration}.test.ts \
  tests/client/{guards-combinators,guards-custom,guards-require,yvee-014-features}.test.ts
```

or `bun run test:baseline` for the whole copied tree (expected red — see the
`needs-app-host` rows).

## Status: runnable now vs needs app host

Measured 2026-11-27 on Bun 1.4.5, macOS, after `bun install`.

| Status | Files | Tests |
| --- | ---: | --- |
| ✅ Runnable now | 67 | 803 pass / 0 fail |
| 🟡 Mixed (some tests need app assets) | 4 | 49 pass / 2 skip / 6 fail |
| 🔴 Needs app host (no collection / built bundle) | 20 | not collectable |
| 🔴 E2E specs (Playwright, app-hosted) | 3 | not executed |

91 `bun test` files in total (67 + 4 + 20), plus 3 copied E2E specs.

### Rossa — server framework

| File | Subject | Status | Here |
| --- | --- | --- | --- |
| `methods/dispatch.test.ts` | `Methods` handler-slot matrix | ✅ | 11 pass |
| `methods/transport.test.ts` | HEAD / async-stream transport | ✅ | 4 pass |
| `guards/auth-credentials.test.ts` | bearer / apiKey / multi-scheme auth | ✅ | 12 pass |
| `guards/body-parsing.test.ts` | json / keys / contentType / multipart / urlencoded / cookies | ✅ | 16 pass |
| `guards/cache-static.test.ts` | `smartCache` + `staticFiles` | 🟡 | 7 pass / 2 fail — `staticFiles` mount serves `../../client` assets |
| `guards/csrf-cors.test.ts` | csrf double-submit, cors allowlist | ✅ | 8 pass |
| `guards/custom-ordering.test.ts` | `createGuard`, ordering, `:param` | ✅ | 11 pass |
| `guards/deny-ip-header.test.ts` | deny / ipFilter / header | ✅ | 8 pass |
| `guards/jwt-auth.test.ts` | `jwtAuth` guard | ✅ | 5 pass |
| `guards/logging.test.ts` | `logger` / `loggerFN` | ✅ | 3 pass |
| `guards/rate-limit-timeout.test.ts` | rateLimit window, timeout 408 | ✅ | 3 pass |
| `guards/security-errors.test.ts` | `security()` headers, errorHandler | ✅ | 4 pass |
| `guards/serve.test.ts` | bound port / startup log (B1/B2) | ✅ | 2 pass |
| `guards/validation-sanitize.test.ts` | validate* / sanitize | ✅ | 14 pass |
| `jwt/*.test.ts` (7) | sign/verify, init, issue/consume, refresh, shapes, combined, sqlite store | ✅ | 37 pass |
| `session/*.test.ts` (10) | flags, expiry, fixation, logout, readonly, signature, sqlite store, … | ✅ | 43 pass |
| `security/auth-config.test.ts` | secret fallback/fail-closed | 🔴 | spawns `server/auth/config.ts` |
| `security/cookie-audit.test.ts` | cookie audit flags | ✅ | 5 pass |
| `security/csrf-matrix.test.ts` | CSRF across verbs | ✅ | 18 pass |
| `security/error-leakage.test.ts` | no stack/path leakage | ✅ | 9 pass |
| `security/header-injection.test.ts` | CRLF/control-char probes | ✅ | 20 pass |
| `security/method-fuzz.test.ts` | route × method matrix | 🟡 | 1 pass / 1 fail — matrix includes client asset routes |
| `security/open-redirect.test.ts` | `res.redirect` safety | ✅ | 19 pass |
| `security/oversized.test.ts` | 1 MiB caps, 413/431 | ✅ | 10 pass |
| `security/rate-limit-login.test.ts` | login 429 shape | ✅ | 4 pass |
| `security/redirect-contract.test.ts` | redirect B1 regression | ✅ | 5 pass |
| `security/tls-notes.test.ts` | TLS dev-server contract | 🔴 | reads `server/serve.ts`; 2 skip / 1 fail |
| `security/traversal.test.ts` | path traversal containment | 🟡 | 25 pass / 2 fail — inside-`client/` controls |
| `mcp/origin.test.ts` | origin allowlisting | ✅ | 17 pass |
| `mcp/protocol.test.ts` | JSON-RPC protocol round-trips | ✅ | 17 pass |
| `mcp/registration.test.ts` | `@mcp` / `registerMCP` mounts | ✅ | 11 pass |
| `mcp/transport.test.ts` | mount method semantics | ✅ | 11 pass |
| `ws/chat.test.ts` | topics subscribe/broadcast | ✅ | 3 pass |
| `ws/chat-history.test.ts` | app `server/chat-store.ts` SQLite chat history | 🔴 | imports `../../server/{lab,chat-store}` |
| `ws/context-data.test.ts` | WS guards before upgrade | ✅ | 5 pass |
| `ws/echo-lifecycle.test.ts` | frame parsing, close codes | ✅ | 5 pass |
| `ws/limits.test.ts` | maxClients / maxPayload / rate limit | ✅ | 5 pass |
| `ws/presence-history.test.ts` | presence/history surface | ✅ | 10 pass |
| `ws/publish-status.test.ts` | publish status mapping | ✅ | 7 pass |
| `ws/sse.test.ts` | SSE framing | ✅ | 6 pass |
| `ws/upgrade.test.ts` | raw handshake routing | ✅ | 4 pass |
| `features/startup.test.ts` | serve startup contract | ✅ | 3 pass |
| `features/responses.test.ts` | multipart / OPTIONS / errorHandler | ✅ | 6 pass |
| `features/guards.test.ts` | guard features over HTTP | ✅ | 22 pass |
| `features/rossa-013.test.ts` | rossa 0.1.3 verification | ✅ | 29 pass |
| `features/rossa-014-sqlite.test.ts` | SQLite helpers | ✅ | 5 pass |
| `features/websocket-013.test.ts` | WS lifecycle/capacity | ✅ | 6 pass |
| `features/jwt.test.ts` | JWT features 13–18 | ✅ | 12 pass |
| `features/session.test.ts` | session features 9–12 | ✅ | 6 pass |
| `features/file-range.test.ts` | `res.file()` byte ranges (0.1.6) | ✅ | 79 pass |
| `features/file-server.test.ts` | `res.fileServer()` / static (0.1.6) | ✅ | 121 pass |

### Yvee — client framework

| File | Subject | Status | Here |
| --- | --- | --- | --- |
| `client/auth-state.test.ts` | app `src/auth/client.ts` with no window | 🔴 | app module |
| `client/data-reconcile.test.ts` | SSR data reconciliation via app `server` | 🔴 | app module |
| `client/form-state.test.ts` | lab CSRF form boundary | 🔴 | app module |
| `client/guards-app.test.ts` | app's real guard exports | 🔴 | app module |
| `client/guards-combinators.test.ts` | `allGuards`/`whenGuard`/`paramsGuard` | ✅ | 19 pass |
| `client/guards-custom.test.ts` | `createGuard` + `app.use` | ✅ | 12 pass |
| `client/guards-require.test.ts` | `requireGuard` contract | ✅ | 14 pass |
| `client/hydration-state.test.ts` | app hydration view state | 🔴 | app module |
| `client/manifest.test.ts` | built `client/` route manifest | 🔴 | needs built bundle |
| `client/ssr-payload.test.ts` | SSR payload vs built client | 🔴 | needs built bundle |
| `client/yvee-014-features.test.ts` | yvee 0.1.4 runtime pins | ✅ | 34 pass |
| `features/yvee.test.ts` | yvee 0.1.3 SSR feature verification | 🟡 | 16 pass / 2 skip / 1 fail — one test imports `../../client/index.js` |
| `features/yvee-hydration.test.ts` | SSR `<body>` marker hydration | ✅ | 5 pass |
| `ssr/*.test.ts` (9) | built Yvee bundle rendering (baseline, head-merge, status, missing, signal, concurrency, listPaths, lab-pages, body-lazy) | 🔴 | `import("../../client")` |

### Xessa — CSS

| File | Subject | Status | Here |
| --- | --- | --- | --- |
| `features/xessa-compiler.test.ts` | compiler API: class maps, nesting, `@runtime` tokens, media, styles, keyframes, source maps | ✅ | 47 pass |
| `features/xessa-project.test.ts` | installed CLI in temp projects: build/check/clean/format | ✅ | 11 pass |
| `features/xessa-app-contract.test.ts` | read-only app contract over committed `.cssx` output | 🔴 | walks app `src/` |

### E2E (Playwright)

Copied only the hydration/data specs the inventory attributes to framework
behavior (10 tests). They need the real app + TLS dev server, so they are
reference-only here.

| File | Subject | Status |
| --- | --- | --- |
| `e2e/data.e2e.ts` | `/lab/data` reconciliation in a browser | 🔴 needs app host |
| `e2e/hydration.e2e.ts` | `/lab/hydration` browser hydration | 🔴 needs app host |
| `e2e/interaction.e2e.ts` | SSR inert → client mount counter | 🔴 needs app host |

`playwright.config.ts` is copied at the repo root for fidelity; its `webServer`
builds and boots the **app** (`builder/html_builder.ts`, `server/serve.ts`).

## Why "needs app host"

These suites are kept deliberately as reference: they assert framework behavior
through the app's own modules or built bundle. Faking an app would change what
they prove, so the imports are left untouched and they fail to collect here:

- `../../client` / `../../client/index.js` — built Yvee bundle (`ssr/*`,
  `client/manifest`, `client/ssr-payload`, one `features/yvee` probe).
- `../../server`, `../../server/lab`, `../../server/chat-store`,
  `../../server/auth/config.ts` — app server modules.
- `../../src/**` — app auth/guards/views.
- app `client/` static assets under `tests/fixtures` static mounts.

Re-run them inside the Server-Client repo (or after building that app's
`client/`) to check the framework change end-to-end.

## Support files (not suites)

| Path | Role |
| --- | --- |
| `helpers/{client,db,html,jwt,server}.ts` | cookie-jar HTTP client, temp SQLite, HTML assertions, forged JWTs, `ROSSA.serve` test server |
| `fixtures/{api-app,methods-app,mcp-app,ws-app}.ts` | fixture apps for guard/method/MCP/WS matrices |
| `fixtures/{session-memory,session-sqlite}.ts` | session stores |
| `fixtures/{jwt-store-memory,jwt-store-sqlite}.ts` | refresh-token stores |
| `features/{ossa-fixture,stores,typed-session.types}.ts`, `features/yvee-fixture.tsx` | feature-suite app/store builders, typed-session probe, Yvee SSR fixture |
| `features/tsconfig.types.json` | self-contained type-probe config (`bunx tsc -p`; `typescript` + `@types/bun` not installed here) |
| `tsconfig.json` (this dir) | sets `jsxImportSource: "yvee"` for the copied `.tsx` fixture |
| `../playwright.config.ts` | copied E2E config (app-hosted `webServer`) |

### Copy adjustments (complete list)

1. `tests/features/yvee-fixture.tsx` — added `/** @jsxImportSource yvee */`
   (the app repo sets this in its root `tsconfig.json`, which xyrah has no
   equivalent of; Bun needs the per-file pragma here).
2. `tests/features/tsconfig.types.json` — dropped `extends: "../../tsconfig.json"`
   and inlined the same strict options (no root tsconfig exists here).
3. `tests/tsconfig.json` — new, so `.tsx` files resolve Yvee's JSX runtime.
4. Root `package.json` — `link:` devDependencies only (plus the
   `@modelcontextprotocol/core` link the MCP protocol suite imports, resolved
   from rossa's own installed tree); added `test:baseline` script.

No `@ohmyqt/u` imports exist in the copied suites, so no `@xyrah/u` rename was
needed.

## Known drift

- `docs/fullstack-guide.md` is a version-pinned snapshot: `@xessa/cli` /
  `@xessa/compiler` **0.1.1**, `@xyrah/oven` **0.0.2**. The workspace packages
  are already **0.1.2** (compiler + CLI) and **0.0.3** (`@xyrah/oven`).
- The copied suites were written/pinned against the app's installed
  **xessa 0.1.1 / rossa 0.1.6 / yvee 0.1.6**. Here they run against
  **xessa 0.1.2 / rossa 0.1.6 / yvee 0.1.7** and are currently green
  (803 pass), so 0.1.2 and yvee 0.1.7 did not break the pinned contracts —
  but the headers' "verified on" versions are the older ones; update headers
  only alongside a re-measured run, and treat new failures first as version
  drift, not as regressions.
- `security/tls-notes.test.ts` self-skips when `.env` is absent; xyrah has no
  `.env`, so its TLS-key assertions are not exercised here.
- The source repo was being rebranded concurrently; file contents compared
  identical at copy time (only the two intentional adjustments above differ).

## Excluded (app-specific, with reasons)

| Path | Tests | Why excluded |
| --- | ---: | --- |
| `guards/lab-routes.test.ts` | 22 | probes the production app's own `/lab/api/*` guard wiring |
| `features/static-cache.test.ts` | 3 | app cache *policy* over the real server + built bundle |
| `components/gridy/*` (9 suites + fixtures) | 86 | app component (board engine) features |
| `components/css.gridy/*` (7 suites + fixtures) | 101 | app component (CSS builder) features |
| `e2e/{auth,chat,css-gridy,dashboard,gridy,lab,smoke}.e2e.ts` | 27 | app auth flows, pages and UI journeys |

`tests/TESTING-INVENTORY.md` still lists all of the above with their original
outcomes; the table above is the copy decision log.
