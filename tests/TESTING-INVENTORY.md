> **Provenance — copied, not re-measured.** This inventory was copied on
> **2026-11-27** from the Server-Client app repo's
> `tests/TESTING-INVENTORY.md`
> at commit `52c8d8904dfe3ed8626c8cec70b667d7e2cb6518` (2026-11-27 15:53 +0800),
> as the XYRAH framework-regression baseline.
>
> - Paths, counts and outcomes below are the **source app repo's** (`tests/...`,
>   `src/...`, `server/...`, `client/...`) and were measured there on rossa
>   0.1.6 / yvee 0.1.6 / `@xessa/*` 0.1.1.
> - Only the framework-behavior suites listed in [`README.md`](README.md) were
>   copied; the app-specific suites (§4 `static-cache`, §4 `lab-routes` §5
>   components, most of §6 E2E) were **not** copied. `README.md` is the
>   file-by-file copy decision log and the current (xyrah) run results.
> - "How to run" below describes the **app** repo (`builder/html_builder.ts`,
>   `server/serve.ts`, `.env` TLS keys). In xyrah, run `bun test tests/...`
>   against the linked sibling packages instead.

# Testing inventory

Complete map of every suite in `tests/`, grouped by framework, with each file's subject and its measured outcome.

- **Run date:** 2026-11-27
- **Bun tier:** `bun test` → **1261 pass · 2 skip · 0 fail · 109 files · 39.8 s** (full-suite run after the Xessa rename and the fixed runtime-token merge-order test)
- **E2E tier:** `bunx playwright test` → **37 passed · 0 failed · 37 tests in 10 files · 1.1 min** (re-run on 2026-11-25 after the expected-noise allowlist)
- **Runtime:** Bun 1.4.5, macOS (darwin)

Every outcome below is from those runs: the Bun tier from the 2026-11-27 full-suite run, the E2E tier from the 2026-11-25 run (the browser stage re-runs it after this migration). Descriptions come from each file's own header comment (or, where a file has no header, its `describe(...)` names); no behavior was inferred.

## Environment (verified installed versions)

| Package | Installed version | Evidence |
| --- | --- | --- |
| `rossa` | **0.1.6** | `node_modules/rossa/package.json`; `bun.lock` → `rossa@0.1.6` |
| `yvee` | **0.1.6** | `node_modules/yvee/package.json`; `bun.lock` → `yvee@0.1.6` |
| `@xessa/compiler` | **0.1.1** | `node_modules/@xessa/compiler/package.json`; `bun.lock` → `@xessa/compiler@0.1.1` |
| `@xessa/cli` | **0.1.1** | `node_modules/@xessa/cli/package.json`; `bun.lock` → `@xessa/cli@0.1.1` |
| `@playwright/test` | **1.65.1** | `node_modules/@playwright/test/package.json` |
| Bun | **1.4.5** | `bun --version` |

Test headers record the framework version at which their facts were originally pinned (rossa 0.1.1 → 0.1.6, yvee 0.1.1 → 0.1.6). The run above executed the whole suite against the installed **rossa 0.1.6 / yvee 0.1.6**.

## Summary

### Bun tier (`bun test`)

| Framework / area | Files | Tests | Pass | Skip | Fail |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Rossa** (server framework) | 66 | 718 | 718 | 0 | 0 |
| **Yvee** (client framework) | 22 | 265 | 263 | 2 | 0 |
| **Xessa** (CSS) | 3 | 68 | 68 | 0 | 0 |
| **App / cross-framework integration** | 2 | 25 | 25 | 0 | 0 |
| **Application components** (Gridy / css.gridy, built on Yvee) | 16 | 187 | 187 | 0 | 0 |
| **Total** | **109** | **1263** | **1261** | **2** | **0** |

Xessa is covered by three capability suites: compiler/API behavior, CLI/project behavior, and a read-only app contract. The 2026-11-27 full-suite run executed the whole app suite against `@xessa/compiler` **0.1.1** / `@xessa/cli` **0.1.1**: 109 files, 1263 tests, 1261 pass, 2 skip, 0 fail.

### E2E tier (`bunx playwright test`)

| Area | Files | Tests | Pass | Fail |
| --- | ---: | ---: | ---: | ---: |
| Browser specs (`tests/e2e/*.e2e.ts`) | 10 | 37 | 37 | 0 |
| **Total** | **10** | **37** | **37** | **0** |

The E2E tier is green. One console entry is tolerated by policy — the anonymous `GET /api/auth/me` 401 on guest-only pages — and nothing else; rationale and scope under [E2E](#e2e-playwright-browser-tier).

### The 2 skips

Both are in the Yvee 0.1.3 feature-verification file (§2.2) and are explicit `test.skip` placeholders deferred to the Playwright layer:

| Test | Why |
| --- | --- |
| “client-applied head emits the same asset href as SSR” | Needs a real browser mount; `TODO(P7)` |
| “a subpath-base favicon actually loads over HTTP” | Needs a served subpath-base app; `TODO(P7)` |

No other suite contains a skipped or todo test.

## How to run

```sh
# Unit / integration (109 files, ~40 s)
bun test

# Browser E2E (10 specs, boots the HTTPS dev server on :3000 itself)
bunx playwright test
```

Prerequisites and tier notes:

- **SSR suites** (`tests/ssr/*`, `tests/client/*`, the built-bundle probes in `tests/features/*`) import the built `client/` entry. If `client/index.js` is missing or stale, build first (as documented in the SSR baseline header); `html_builder` runs `xessa build` for the `.cssx` style sources before Oven bundles `client/`:
  ```sh
  bun run builder/html_builder.ts
  ```
- **Playwright** needs the dev TLS keys in `.env` (`TLS_KEY`/`TLS_CERT`); its `webServer` runs `bun run builder/html_builder.ts && bun run server/serve.ts` and uses `https://localhost:3000` with `ignoreHTTPSErrors`.
- **`bun test` does not include `tests/e2e/`**: Bun only discovers `*.test.ts(x)` / `*.spec.ts`, while browser specs use the `*.e2e.ts` suffix that `playwright.config.ts` matches.
- The TLS contract-notes file self-skips when `.env` is absent; in this run the keys were present, so all 3 tests ran.

---

# 1. Rossa — server framework

66 files · 718 tests · ✅ 718 pass / 0 skip / 0 fail.

## 1.1 Routing & `Methods` dispatch

| File | Description | Outcome |
| --- | --- | --- |
| `tests/methods/dispatch.test.ts` | `Methods` handler-slot matrix over `app.test(Request)`: dispatch, body round-trips, `OPTIONS`/`Allow`, `EVENT` routing and unimplemented-method fallbacks (pinned to rossa@0.1.4). | ✅ 11 pass |
| `tests/methods/transport.test.ts` | `Methods` pins that need a real socket: HEAD keeps handler headers and strips the body (no `HEAD→get` fallback), plus `res.event.asyncStream` frame streaming surviving client cancel. | ✅ 4 pass |

## 1.2 Guard catalog (P2 inventory)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/guards/auth-credentials.test.ts` | `authBearer`, `apiKey`, multi-scheme `auth` and `authorize` status/body contract (401/403 shapes). | ✅ 12 pass |
| `tests/guards/body-parsing.test.ts` | `json`, `keys`, `contentType`, `multipart`, `urlencoded`, `cookies`; pins `json` populating `ctx.body`, multipart MIME preservation (B5) and `urlencoded` having no observed reject path. | ✅ 16 pass |
| `tests/guards/cache-static.test.ts` | `smartCache` (GET-only, full-URL keys, bypass headers, per-entry expiry, module-level store) and `staticFiles` prefix-boundary matching. | ✅ 9 pass |
| `tests/guards/csrf-cors.test.ts` | `csrf` double-submit against `csrf_token`, and `cors` allowlist reflection/`Vary` plus the B4 fix (no wildcard ACAO on rejection); preflight 204 + `Allow`. | ✅ 8 pass |
| `tests/guards/custom-ordering.test.ts` | `createGuard` factories, class- vs method-level `@use`, `app.use` prepend ordering, method matrix and `:param` segment matching. | ✅ 11 pass |
| `tests/guards/deny-ip-header.test.ts` | `deny` (with/without `when`), `ipFilter` reading Bun's `requestIP` (exact + CIDR) and `header` rules. | ✅ 8 pass |
| `tests/guards/jwt-auth.test.ts` | `jwtAuth` guard plus the recorded constraint that lifetime is service-level `tokenValidity` in minutes; refresh-token store cross-referenced to the JWT group. | ✅ 5 pass |
| `tests/guards/logging.test.ts` | `logger(label)` and `loggerFN(formatter)` output formats, captured with a `console.log` spy. | ✅ 3 pass |
| `tests/guards/rate-limit-timeout.test.ts` | `rateLimit` key shape/window reset (1500 ms window, 1600 ms wait) and `timeout` 408 with the server still serving afterwards. | ✅ 3 pass |
| `tests/guards/security-errors.test.ts` | `security()` default headers (CSP/HSTS opt-in, `false` removes) and `errorHandler` returning plain-text 500 with no stack, message or path. | ✅ 4 pass |
| `tests/guards/serve.test.ts` | P0 regressions: `serve()` hands the ready callback the OS-bound port and `Bun.Server` (B1), and the startup log prints the bound URL (B2). | ✅ 2 pass |
| `tests/guards/validation-sanitize.test.ts` | `validateQuery`/`validateForm`/`validateUrl`/`sanitize`: schema replacement, 400/414 paths, B6 query-string traversal rejection, default escaping and `sanitizeString` override. | ✅ 14 pass |

## 1.3 JWT

| File | Description | Outcome |
| --- | --- | --- |
| `tests/jwt/combined.test.ts` | `jwtAuth` + `jwtRefresh` on one route in both orders: claims placement, refresh-token rotation/consumption, 401 on expired access + valid refresh (B9 fixed). | ✅ 5 pass |
| `tests/jwt/init.test.ts` | `JWTAuthService.init()` over SQLite: awaited `initialize()`, idempotent `CREATE TABLE IF NOT EXISTS`, bad-path rejection; the Map-backed store is used only here as a non-persistent contrast. | ✅ 4 pass |
| `tests/jwt/issue-consume.test.ts` | `issue` persists the refresh row (read back directly) and `consume` is atomic single-use, proven by racing 12 concurrent consumes on one token. | ✅ 4 pass |
| `tests/jwt/refresh-flow.test.ts` | `jwtRefresh` reads `x-refresh-token`, consumes single-use tokens, stores the replacement pair, and rejects with `WWW-Authenticate: Bearer` + `error_code` `invalid`/`expired`/`reused`. | ✅ 5 pass |
| `tests/jwt/response-shapes.test.ts` | Verbatim 401 shapes for every JWT reject path: `sendError` JSON, no ACAO (B4), `jwtAuth` message without `error_code`, refresh message with one. | ✅ 11 pass |
| `tests/jwt/sign-verify.test.ts` | `sign` adds `iat`/`exp`/`jti`, lifetime comes from `tokenValidity` minutes (fractions allowed, 1 s expiry floor), and `verify` returns `null` for wrong secret/tamper/garbage/truncation. | ✅ 5 pass |
| `tests/jwt/sqlite-store.test.ts` | Refresh-token persistence proof: a second service/store on the same file sees tokens and consumed state; distinct files never share tokens. | ✅ 3 pass |

## 1.4 Sessions (P3)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/session/concurrent-write.test.ts` | A guard and a handler mutating in one request land in a single load/save write after the handlers finish. | ✅ 3 pass |
| `tests/session/cookie-flags.test.ts` | `AuthConfig` → `Set-Cookie`: `Expires` from `COOKIE_LIFETIME` (not `Max-Age`), `Max-Age` only for numeric overrides/removal, and `Secure` read from the raw header. | ✅ 5 pass |
| `tests/session/expiry.test.ts` | Strict `date > now` expiry: an expired row is treated as a fresh anonymous session and the post-handler cleanup deletes it and expires the cookie. | ✅ 4 pass |
| `tests/session/fixation.test.ts` | Login rotates the session id: the pre-login sid is deleted, a new signed sid is minted and only that one persists; the captured old cookie stops authenticating. | ✅ 2 pass |
| `tests/session/logout.test.ts` | Clearing all data keys marks the session modified, causing `deleteSession`, a deleted row and `Max-Age=0`. | ✅ 3 pass |
| `tests/session/max-cookie-size.test.ts` | B8: the cookie is serialized before `saveSession`, so overflow answers a JSON 500 with no `Set-Cookie` and leaves no orphan row. | ✅ 3 pass |
| `tests/session/readonly.test.ts` | Native `session({ auth, readonly: true })` mount: `isReadOnly`, discarded writes with a warning, and no persist/delete, asserted against the SQLite row. | ✅ 4 pass |
| `tests/session/require-session.test.ts` | `requireSession` + `SessionValidator`: valid signature, existing row, unexpired and not-new; async validators are awaited and it never re-reads the cookie. | ✅ 7 pass |
| `tests/session/signature-tamper.test.ts` | HMAC-signed `payload.signature` cookies: tampered signature, tampered payload or missing separator all downgrade to anonymous. | ✅ 6 pass |
| `tests/session/sqlite-store.test.ts` | ORM-backed store proof: schema from `Column`s, a second connection and a second server accept the original cookie, the Map store loses state, and writes are write-behind. | ✅ 6 pass |

## 1.5 Security hardening (P6)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/security/auth-config.test.ts` | Child-process secret probes: development fallback secret, production fail-closed without `SECRET_KEY`, production uses the provided secret (no server or socket). | ✅ 3 pass |
| `tests/security/cookie-audit.test.ts` | Cookie audit across login/logout with a Map-backed store: exact `Set-Cookie` flags, `Max-Age=0` removal, and the sid never appears in bodies or logs. | ✅ 5 pass |
| `tests/security/csrf-matrix.test.ts` | CSRF across POST/PUT/PATCH/DELETE with GET exempt; missing/mismatched tokens answer 403, and rotation is the application's (stateless double-submit) contract. | ✅ 18 pass |
| `tests/security/error-leakage.test.ts` | Error leakage: `errorHandler` plain-text 500, bare throw 500 with empty body, `json()` parser-only messages/415; every body scanned for stacks, paths and class names. | ✅ 9 pass |
| `tests/security/header-injection.test.ts` | CRLF/header-injection probes in path and query; 0.1.3 B2 makes reflected control characters sanitize instead of poisoning the response builder. | ✅ 20 pass |
| `tests/security/method-fuzz.test.ts` | Every route × {GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS}: known status set only, no 500, no stack/path in any body. | ✅ 2 pass |
| `tests/security/open-redirect.test.ts` | `res.redirect` safety: off-origin/protocol-relative/backslash/scheme/encoded targets → 400 with no `Location`, bare relatives normalized, control characters rejected. | ✅ 19 pass |
| `tests/security/oversized.test.ts` | Size limits: 1 MiB `json`/`urlencoded`/`multipart` caps and 413 shape (B3), `{ maxSize }` overrides, Bun's ~16 KiB header cap → 431, and the server keeps serving. | ✅ 10 pass |
| `tests/security/rate-limit-login.test.ts` | Login rate-limit shape (429 + `X-RateLimit-*` + `Retry-After`, every request counted) and a credential-oracle check (generic 401 for both failures). | ✅ 4 pass |
| `tests/security/redirect-contract.test.ts` | B1 regression: as of rossa 0.1.4 `redirect` is safe by default, `redirectLocal` is an alias, `redirectExternal` is the only off-origin path, and `isLocalRedirectTarget` shares the logic. | ✅ 5 pass |
| `tests/security/tls-notes.test.ts` | TLS contract precondition: the dev server is HTTPS-only and references `TLS_KEY`/`TLS_CERT`; skips when `.env` is absent (present here, so it ran). | ✅ 3 pass |
| `tests/security/traversal.test.ts` | Path traversal/static containment with production's catch-all wiring: root escape → 403, NUL → 400, unknown/underscore → 404, encoded `..` variants probed as the real attack shape. | ✅ 27 pass |

## 1.6 MCP (P12)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/mcp/origin.test.ts` | Origin allowlisting layer: exact `scheme://host:port`, port-agnostic hostnames (not subdomains), `scheme://*` wildcards (0.1.5 B2) and non-web SDK patterns; no `Origin` always passes. | ✅ 17 pass |
| `tests/mcp/protocol.test.ts` | MCP protocol round-trips as raw JSON-RPC with SDK schema validation: legacy version echo list, modern versions downgraded to `2025-11-25`, tool/resource exchanges. | ✅ 17 pass |
| `tests/mcp/registration.test.ts` | Registration/mount layer: `@mcp` + `registerMCP` for controller class or instance, raw factory mounts, fresh `McpServer` per exchange, `serverInfo` naming and `basePath`. | ✅ 11 pass |
| `tests/mcp/transport.test.ts` | Mount method semantics: only POST is served (others 405 with `allow: POST`), stateless legacy handler with no session id, single SSE success frame, unmounted methods 404. | ✅ 11 pass |

## 1.7 Realtime — WebSocket & SSE

| File | Description | Outcome |
| --- | --- | --- |
| `tests/ws/chat.test.ts` | Chat over Rossa topics: `subscribe`/`broadcast` (publisher excluded), join member list from `getMemberDetails`, admin as advisory state only, and topic isolation. | ✅ 3 pass |
| `tests/ws/chat-history.test.ts` | Real lab chat persistence: `server/chat-store.ts` WAL/round-trip/restart/integrity/checkpoint plus the production controller replaying `type: "history"` frames on reconnect, all on disposable DBs. | ✅ 13 pass |
| `tests/ws/context-data.test.ts` | `@use` WS guards run before `server.upgrade`; `ctx.data` → `this.contextData`, manager id/nickname from chat user, and a rejecting guard answers 401 without upgrading. | ✅ 5 pass |
| `tests/ws/echo-lifecycle.test.ts` | Frame pre-parsing (`text`/`json`/`topic`), verbatim server close codes, and `drain()`/`send() === -1` backpressure behaviour. | ✅ 5 pass |
| `tests/ws/limits.test.ts` | Per-topic `maxClients`/`maxPayloadSize` and the serve-time `WssMessageRateLimit` (per-socket fixed window, 1008 + reason on overflow). | ✅ 5 pass |
| `tests/ws/presence-history.test.ts` | rossa 0.1.5 presence/history surface on isolated topics: join/leave frames with per-event switches, history replay oldest→newest with limit, typed `manager.members`. | ✅ 10 pass |
| `tests/ws/publish-status.test.ts` | `TopicPublishResult` status mapping from Bun's publish result (`0→dropped`, `-1→backpressured`, `>0→sent`) and `oversize` short-circuit. | ✅ 7 pass |
| `tests/ws/sse.test.ts` | SSE via `Methods.event`: selected by `Accept: text/event-stream`, `eStream` ≥1000 ms clamp, `retry`/`id`/`event`/`data` framing, headers and client-cancel `onCancel`. | ✅ 6 pass |
| `tests/ws/upgrade.test.ts` | Raw handshake routing: `req.isWSS` → `processWSS` with guards before `upgrade`, per-connection controller instance, `open()` state, unknown path 404/close 1006. | ✅ 4 pass |

## 1.8 Framework feature-verification suites

| File | Description | Outcome |
| --- | --- | --- |
| `tests/features/startup.test.ts` | Feature 1 in-process startup contract: `serve({ port: 0, fn })` reports the OS-assigned port and bound `Bun.Server`, the log shows the bound URL, direct options are accepted. | ✅ 3 pass |
| `tests/features/responses.test.ts` | Features 6 and 8: multipart MIME preservation and documented rejection shapes (`security()`, `OPTIONS` 204 + `Allow`, plain-text `errorHandler` 500). | ✅ 6 pass |
| `tests/features/guards.test.ts` | Features 2–5 and 7 over real HTTP: guard error config, CORS on errors, strict `urlencoded`, unified `ctx.body` and query-aware `validateUrl`. | ✅ 22 pass |
| `tests/features/rossa-013.test.ts` | rossa 0.1.3 verification: redirect targets, header sanitization and form body caps, with the 0.1.4 redirect flips re-pinned where they superseded it. | ✅ 29 pass |
| `tests/features/rossa-014-sqlite.test.ts` | rossa 0.1.4 SQLite helpers: `createSqliteDatabase`, `configureSqlite`, `sqliteIntegrityCheck`, `sqliteWalCheckpoint`, with PRAGMA readback in disposable temp dirs. | ✅ 5 pass |
| `tests/features/websocket-013.test.ts` | rossa 0.1.3 WebSocket lifecycle/capacity: pre-upgrade `capacityTopics` → 503, `onClose` before cleanup, `terminate`, and the deprecated `close` alias. | ✅ 6 pass |
| `tests/features/jwt.test.ts` | Features 13–18: refresh-reason taxonomy, `WWW-Authenticate`, combined-route ordering/`jwtRotate`, per-call lifetimes, the cleanup hook and claim-once, with expired tokens forged (no sleeps). | ✅ 12 pass |
| `tests/features/session.test.ts` | Features 9–12: session mounts/rotation, millisecond lifetimes, cookie-before-persist and typed `SessionContext`; every SQLite store gets a fresh file and no timers or sleeps are used. | ✅ 6 pass |
| `tests/features/file-range.test.ts` | rossa **0.1.6** `res.file()` transport & byte ranges: BunFile vs `Uint8Array`, `Accept-Ranges`, 206/416, `If-Range`, ETag/Last-Modified conditionals, multi-range first-range policy, `Vary`; also records open **B9** (304 omits `Vary`) as observed-not-required. | ✅ 79 pass |
| `tests/features/file-server.test.ts` | rossa **0.1.6** whole static path over real HTTP: `res.fileServer()`, `staticFiles()` global/prefix mounts, `isFile()`, MIME/media types, the 51200-byte small/large split, caching/conditional requests, `Range`, HEAD, error shapes and concurrency. | ✅ 121 pass |

> **File-transport round (rossa 0.1.5 → 0.1.6):** these two suites found B1–B8 on rossa 0.1.5, all fixed and re-verified in 0.1.6, alongside the seven shipped requests F1–F7; one low-severity defect (**B9**) remains open. Ledgers: `.ai/frameworks/rossa-bug.md`, `.ai/frameworks/rossa-feature.md`, `.ai/frameworks/archive/rossa/bugs-0.1.6.md`, `.ai/frameworks/archive/rossa/features-0.1.6.md`; evidence `.ai/reports/REPORT-FILE-TRANSPORT-{A,B,016}.md`.

---

# 2. Yvee — client framework

22 files · 265 tests · ✅ 263 pass / 2 skip / 0 fail.

## 2.1 Client modules (Bun, no DOM)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/client/auth-state.test.ts` | `src/auth/client.ts` with no window: import-safety, `isAuthUser` shape validation, in-memory session cache, the `yvee.auth.session` key and JSON round-trip. | ✅ 30 pass |
| `tests/client/data-reconcile.test.ts` | SSR request-data reconciliation: `withStatus({ data })` serializes into `<script id="ssr">`, `page.data`/`ssrData()` behaviour on server and during the single-use hydration pass, local branch afterwards. | ✅ 9 pass |
| `tests/client/form-state.test.ts` | Lab CSRF form view boundary: submits through `requestForm`/`requestJSON` with `csrf`, pins the server wire shape (`x-csrf-token` + `csrfToken`) and result markup the E2E lab spec reads. | ✅ 4 pass |
| `tests/client/guards-app.test.ts` | The real `src/auth/guards.ts` exports: `GuardContext.server` (0.1.5) lets the client branch run in Bun; session/guest guards, cookie-only `/api/auth/me` fallback and redirect decisions. | ✅ 17 pass |
| `tests/client/guards-combinators.test.ts` | `allGuards`/`whenGuard`/`paramsGuard`: sequential first-decision semantics, per-guard `signal.throwIfAborted()`, predicate short-circuit and param validation. | ✅ 19 pass |
| `tests/client/guards-custom.test.ts` | `createGuard` factories and `app.use(...guards)`: append/chainable registration, global-then-page evaluation order, and the error page rendered on a `stop`. | ✅ 12 pass |
| `tests/client/guards-require.test.ts` | `requireGuard` unit contract with a mock context: `GuardResult` variants, `GuardContext` shape (no `navigate()`), allow-on-truthy and fallback factories invoked only on rejection. | ✅ 14 pass |
| `tests/client/hydration-state.test.ts` | Hydration lab module-level `State`: `renderDom` snapshot vs live stateful binding, and click handlers callable at the render layer without a DOM. | ✅ 7 pass |
| `tests/client/manifest.test.ts` | Built bundle route manifest: `.app`/`.withStatus()`, `listRoutes()` page+socket entries, deduped `listPaths()` with literal `:param` samples, and custom `base` prefixing. | ✅ 11 pass |
| `tests/client/ssr-payload.test.ts` | SSR payload/hydration metadata against the built client: `renderJSONScript`/`serializePayload` escaping, the `id="ssr"` bootstrap on every document, and what the hydrate mount parses. | ✅ 18 pass |
| `tests/client/yvee-014-features.test.ts` | Yvee 0.1.4 runtime pins for the ten adopted/evaluated features, verified against `node_modules/yvee/dist` since no CHANGELOG ships; browser-only branches left to E2E. | ✅ 34 pass |

## 2.2 Yvee feature verification

| File | Description | Outcome |
| --- | --- | --- |
| `tests/features/yvee.test.ts` | Yvee 0.1.3 SSR-side features: relative head hrefs resolved against `base`, `data:` hrefs pass-through, manifest exposure and guard `stop` → structured 403. Archived 0.1.1 repros live in `.ai/frameworks/archive/yvee/bugs-0.1.1.md`. | ✅ 17 pass · 2 skip (browser-only, deferred to P7) |
| `tests/features/yvee-hydration.test.ts` | Yvee 0.1.3 hydration of SSR `<body>` markers: `data-error` written for guard-stop pages and restored after the client mount, absent on a normal 200 page (runs the real mount against an element stub). | ✅ 5 pass |

## 2.3 SSR (Yvee renderer through the built app; cross-framework with Rossa)

These render the built Yvee bundle. The `baseline` suite also exercises HTTP status and asset serving, so it is **Yvee + Rossa**.

| File | Description | Outcome |
| --- | --- | --- |
| `tests/ssr/baseline.test.ts` | P0 characterization of the landing app: three SSR pages and markers, `<base href="/">`, per-page stylesheets, static asset content types, unknown-path 404s and the catch-all built bundle. | ✅ 12 pass |
| `tests/ssr/body-lazy.test.ts` | Lazy `Page.body()` dynamic import: first render resolves the module, later renders hit the cache, both produce the same normalized document. | ✅ 4 pass |
| `tests/ssr/concurrency.test.ts` | 50 concurrent `App.withStatus` renders across the three landing routes, proving no title/stylesheet/class/marker bleed from the shared `Yvee` instance. | ✅ 1 pass |
| `tests/ssr/head-merge.test.ts` | `Page.head()` merged with app head: per-page title/description, app favicon, `/app.css` and page CSS each once in a stable order. | ✅ 4 pass |
| `tests/ssr/lab-pages.test.ts` | Six lab pages rendered from the built bundle (no Rossa socket): 200 + title/h1/stylesheet/base, plus the characterized guard/param rejections (403 `data-error`, 404s). | ✅ 12 pass |
| `tests/ssr/listPaths.test.ts` | `Yvee#listPaths()` vs Rossa's routes: exactly the sixteen Yvee pages, with Rossa-only `/api/auth/*`, `/lab/api/*` and asset catch-alls deliberately absent. | ✅ 8 pass |
| `tests/ssr/missing.test.ts` | Malformed URL normalization (`""`, `"?"`, `about`, query/trailing slash) and the built-in `MissingPage` rendering a 404 with the path echoed in `role="status"`. | ✅ 12 pass |
| `tests/ssr/signal.test.ts` | `App.withStatus({ signal })` cancellation: pre-aborted rejects with `AbortError`, mid-render abort emits no partial document, and a fresh render still succeeds. | ✅ 4 pass |
| `tests/ssr/status.test.ts` | `withStatus` status propagation on the built entry: registered routes 200, unregistered URLs render `MissingPage` with 404 rather than landing content. | ✅ 9 pass |

---

# 3. Xessa — CSS

3 files · 68 tests · ✅ 68 pass / 0 skip / 0 fail. These pin the installed `@xessa/compiler` / `@xessa/cli` **0.1.1** behavior and the repository's committed generated contract. Confirmed findings live in `.ai/frameworks/Xessa/features/` and `.ai/frameworks/Xessa/bugs/`.

| File | Description | Outcome |
| --- | --- | --- |
| `tests/features/xessa-compiler.test.ts` | Extended compiler API: prefixed/camelCase class maps and naming, nested selectors and attributes, reserved/camelCase collisions, `@variables` and namespaces, `@runtime` tokens (prefix, dark, namespaced emission, entry overrides), media aliases/grouping, `styles` imports, groups, keyframes, emit flags, source maps, formatter idempotence and parser recovery. The runtime merge-order test now pins the 0.1.1 fix (later style import wins, no diagnostic; a referenced `$name` still reports `XESSA2001`) recorded under `.ai/frameworks/Xessa/bugs/`. | ✅ 47 pass |
| `tests/features/xessa-project.test.ts` | Spawns the installed CLI in temp projects: `check` writes nothing, `build` writes CSS/map/`.d.ts`/manifest, minified default vs `--no-minify`, `clean` ownership/hash rules, `XESSA5001` collisions, empty `include` exit 2, `format --check`/rewrite idempotence, source maps, `css-dir` lists, `emit-css: false` and `import-css: true`. | ✅ 11 pass |
| `tests/features/xessa-app-contract.test.ts` | Read-only app contract for the committed output: `xessa.config.json` aliases, route-imported page CSS existence, page/global map-to-CSS resolution, `--app-*` shell tokens, fixed `--dk-*`/`--ios-*`/`--gy-*`/`--cg-*` portable tokens, Gridy rename/no-union contract, no legacy style sources, and expected shell/page bindings. | ✅ 10 pass |

CSS *emission* for the app (page stylesheets, class maps, hashed bundles) is also covered indirectly by the SSR head-merge and baseline characterization suites, the built-bundle manifest probe and the Playwright `smoke`/`css-gridy` specs; those are app-level assertions, not compiler API probes.

---

# 4. App / cross-framework integration

2 files · 25 tests · ✅ 25 pass / 0 skip / 0 fail.

| File | Description | Outcome |
| --- | --- | --- |
| `tests/features/static-cache.test.ts` | App-layer cache policy over the real server: SSR HTML always `no-cache`, unhashed assets revalidate, content-hashed bundles immutable for a year (needs the built `client/index.js`). | ✅ 3 pass |
| `tests/guards/lab-routes.test.ts` | P7a real-app guard probes: the production `ROSSA` instance pushed through `ROSSA.test(new Request(...))` — no socket, no login — covering `/lab/api/probe/*` accept+reject for bearer, API key, JWT, CSRF and rate limit. | ✅ 22 pass |

---

# 5. Application components (Gridy / css.gridy, built on Yvee)

16 files · 187 tests · ✅ 187 pass / 0 skip / 0 fail. These are app feature suites (not framework API probes) that render with Yvee's `dom`/`renderDom`; they are grouped here so the framework sections stay about `rossa`/`yvee`/`xessa`.

## 5.1 Gridy (node/board engine)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/components/gridy/binding.test.ts` | G02 typed field bindings and transaction notifications. | ✅ 7 pass |
| `tests/components/gridy/canvas.test.tsx` | Board SSR shell and canvas geometry (G01/G07), gesture arbitration and wire policies (G05/G09/G10), selection/marquee/toolbar (G08), collapse/groups/compact projection (G11/G12), keyboard/context actions (G13) and teardown primitives (G15). | ✅ 23 pass |
| `tests/components/gridy/commands.test.ts` | Atomic command batches and standalone `applyGridyCommand`, plus resize, collapse and disconnect commands. | ✅ 10 pass |
| `tests/components/gridy/geometry.test.ts` | Preview anchor translation by the drag delta (frozen result object). | ✅ 3 pass |
| `tests/components/gridy/history.test.ts` | G05 history granularity/no-ops (a move batches, a no-op adds none) and G06 delete/duplicate/edge replacement. | ✅ 9 pass |
| `tests/components/gridy/model.test.ts` | G03 connection validation, G04 dynamic rows/slots and G12 group bounds/membership. | ✅ 17 pass |
| `tests/components/gridy/registry.test.ts` | Runtime definition/document validation, including `GridyDefinitionError`/`GridyValidationError`. | ✅ 4 pass |
| `tests/components/gridy/serialization.test.ts` | G14 JSON-safe document serialization/deserialization and codecs (including the date codec). | ✅ 6 pass |
| `tests/components/gridy/ssr.test.tsx` | G01 SSR/hydration stability and board isolation, G15 disposal, G16 dependency boundary. | ✅ 7 pass |

## 5.2 css.gridy (CSS builder)

| File | Description | Outcome |
| --- | --- | --- |
| `tests/components/css.gridy/css-domain.test.ts` | C01 selector formatting/detection, C05 media formatting/parsing, C06 conservative minification, C01/C02 rule serialization/dedup, C03 variable roots/aliases/cycles and C06 CSS import parsing. | ✅ 15 pass |
| `tests/components/css.gridy/data.test.ts` | C07 data outputs, template-path safety (parse/read), pure HTML inspection, repeat ordering into a DOM child slot and the reference demo factory. | ✅ 11 pass |
| `tests/components/css.gridy/evaluate-css.test.ts` | CSS chain evaluation: minimal C01 chain, C02 source-Y cascade and merged declaration order, C04 dynamic property row ports, C03/C05 responsive/animation chains, C07/C08 data/repeat/DOM/script. | ✅ 21 pass |
| `tests/components/css.gridy/html.test.ts` | HTML escaping/attributes, C08 templating and HTML→elements conversion, C09 script/document generation, element arrangement and preview-detection transforms. | ✅ 13 pass |
| `tests/components/css.gridy/nodes.test.ts` | css.gridy node definitions, CSS chain through definitions, builder-shell SSR and composed node bodies. | ✅ 14 pass |
| `tests/components/css.gridy/preview.test.ts` | Preview/viewer/popout documents, the preview controller, and dock/popout behaviour. | ✅ 8 pass |
| `tests/components/css.gridy/project.test.ts` | Native project envelope, legacy migration/compat export, session persistence, CSS/HTML imports, and export manifest + ZIP archive. | ✅ 19 pass |

---

# 6. E2E (Playwright, browser tier)

`tests/e2e/*.e2e.ts` · 10 files · 37 tests · run **2026-11-25** (re-run after the expected-noise allowlist): **37 passed, 0 failed** (1.1 min).

| File | Description | Outcome |
| --- | --- | --- |
| `tests/e2e/auth.e2e.ts` | Full auth journey on the SQLite slice: anonymous redirect → register (auto-login) → protected page → reload → logout → login → API refresh rotation, with a timestamp-suffixed user per run. | ✅ 1 pass |
| `tests/e2e/chat.e2e.ts` | Two independent browser contexts join the same Rossa topic and both render each other's messages; the SSE ticker panel is asserted on both pages. | ✅ 1 pass |
| `tests/e2e/css-gridy.e2e.ts` | css.gridy builder after hydration: shell, in-board palette/commands, dock/export dialog, plus C15 desktop/narrow and light/dark layout states. | ✅ 3 pass |
| `tests/e2e/dashboard.e2e.ts` | Dashboard nested regions (Yvee 0.1.6 `regionTree`/`regionLevel`): default/analytic chrome, in-place leaf swap, notice tones, unsaved-draft navigation block, narrow viewport and leaf-failure rollback. | ✅ 7 pass |
| `tests/e2e/data.e2e.ts` | `/lab/data` SSR data reconciliation in a browser: document carries `id="ssr"` + reconciled mode, hydration keeps data, client nav shows the local branch, reload reconciles again. | ✅ 5 pass |
| `tests/e2e/gridy.e2e.ts` | Showcase `?sample=` regions: deep links/in-place switching/active nav/preserved board state, SSR+hydration of both samples, typed calculator commits/undo and row transfer. | ✅ 4 pass |
| `tests/e2e/hydration.e2e.ts` | Real `/lab/hydration` hydration: shell + initial values, increment/append/reset without reload, client-nav persistence and reload reset of the module-level state. | ✅ 4 pass |
| `tests/e2e/interaction.e2e.ts` | Hydration proof: the SSR counter is inert until the client bundle mounts, then clicks mutate Yvee `State` in place with no document reload. | ✅ 1 pass |
| `tests/e2e/lab.e2e.ts` | Lab routes from a real browser: anonymous `/lab/guard` redirect, `?block=1` stop, invalid `:param` 403 page, valid param value, and the CSRF double-submit form (success/token-less/tampered). | ✅ 5 pass |
| `tests/e2e/smoke.e2e.ts` | Six public pages render hydrated HTML with the shell wordmark and shared stylesheet, asserting no console errors, page errors or failed requests; only the anonymous `/api/auth/me` 401 on guest-only pages is allowlisted. | ✅ 6 pass |

### Expected-noise policy (2026-11-25)

`smoke.e2e.ts` keeps a zero-noise stance for console errors, page errors and failed requests on every page, with exactly one allowlisted exception:

- On guest-only pages (`GUEST_ONLY_PATHS`, currently only `/login`), the anonymous session probe `GET /api/auth/me` is *supposed* to answer 401 — the page is gated by `@use(guestGuard)` in `src/pages/login/login.route.tsx`, and `hasSession()` probes the API on mount. Chromium logs that HTTP status as `Failed to load resource: the server responded with a status of 401 (Unauthorized)`, so the spec drops that single entry through `isExpectedGuestAuthProbe`, which requires both the "Failed to load resource … 401" message text and the `/api/auth/me` message URL (the URL is the failing resource Chromium reports for this entry).
- Everything else still fails the test: any other console error, any console error on a non-guest page, any uncaught page error, and any failed request (`requestfailed`). Page errors and failed requests have no allowlist at all.

History: the earlier 2026-11-25 run was **36 passed / 1 failed**, because the strict `expect(noise.consoleErrors).toEqual([])` on `/login` tripped on that expected 401 rather than on a regression (the page rendered correctly, with no page errors or failed requests). The fix narrowed the test's noise policy only; no application, guard, server or assertion-strength change was made, and the re-run is 37/37.

---

# 7. Helpers & fixtures (not suites)

Support code only; not discovered by `bun test` and with no outcomes of their own.

| Path | Role |
| --- | --- |
| `tests/helpers/{client,db,html,jwt,server}.ts` | HTTP client wrapper, temp SQLite files/sweeping, HTML/link/marker assertions, forged JWTs, `ROSSA.serve` test server. |
| `tests/fixtures/{api-app,methods-app,mcp-app,ws-app}.ts` | Fixture apps for the guard/method/MCP/WS matrices. |
| `tests/fixtures/{session-memory,session-sqlite}.ts` | Session stores (Map contrast and ORM-backed). |
| `tests/fixtures/{jwt-store-memory,jwt-store-sqlite}.ts` | Refresh-token stores for the JWT suites. |
| `tests/features/{ossa-fixture,stores,typed-session.types}.ts` | Shared feature-suite app/store builders and type-level helpers. |
| `tests/components/gridy/{fixtures,types.fixture}.ts`, `tests/components/css.gridy/fixtures.ts` | Component-suite board/builders and typed fixtures. |

---

# 8. Cross-cutting notes

- **Cross-framework suites:** `tests/ssr/*` = Yvee rendering + (in the baseline file) Rossa HTTP; the Yvee feature-verification and hydration documents = Yvee only; the static-cache probe = app policy over Rossa static serving; the lab-routes guard probe = the production Rossa app; the Playwright specs exercise Yvee + Rossa together (auth/chat/data/hydration/dashboard/gridy smoke).
- **Version pinning:** facts in headers are dated against the version they were verified on (e.g. P2 guards against rossa@0.1.1–0.1.2, file transports against 0.1.5→0.1.6, Yvee 0.1.2→0.1.6). Current installs are rossa 0.1.6 / yvee 0.1.6 / `@xessa/compiler` 0.1.1 / `@xessa/cli` 0.1.1, and the 2026-11-25 run used rossa 0.1.6 / yvee 0.1.6.
- **Ledgers:** framework defects/features live in `.ai/frameworks/` (`rossa-bug.md`, `rossa-feature.md`, `yvee-bug.md`, `yvee-feature.md`) with dated archives in `.ai/frameworks/archive/{rossa,yvee}/`, plus per-finding Xessa records in `.ai/frameworks/Xessa/{features,bugs}/` indexed in `.ai/frameworks/Xessa/TRIAGE.md`. Open items: rossa file-transport defect **B9** (low) and the Yvee `regionTree` level-metadata feature request (`.ai/frameworks/Yvee/features/regiontree-level-metadata.md`). The Xessa runtime-token merge-order bug is **fixed in 0.1.1** and the five capability feature requests are **answered** (1 rejected, 2 deferred, 2 won’t fix), so no Xessa item is open; the dashboard E2E suite covers the Yvee workaround, and the Xessa app-contract suite covers the app workarounds. The Xessa suites total 47 + 11 + 10 = 68 and the full run is 109 files / 1263 tests / 1261 pass / 2 skip / 0 fail. The rossa static-cache validator record is fixed in 0.1.6.
- **Consistency check:** the 109 files counted by `bun test` = 107 `*.test.ts` + 2 Gridy `*.test.tsx` files (canvas and ssr); every one appears exactly once in the per-file tables above, and the Playwright `*.e2e.ts` specs (10 files, 37 tests) appear only in §6.
