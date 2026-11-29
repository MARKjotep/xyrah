/**
 * P12 / rossa 0.1.4 — layer C: Origin allowlisting.
 *
 * rossa normalizes the `origin` option (`McpOptions.origin`) into exact
 * origins (`scheme://host[:port]`) and hostname patterns, then delegates the
 * decision to the SDK's `originValidationResponse`. Pinned:
 * - A request without `Origin` always passes — even when an allowlist is set.
 * - Full origins match exactly (scheme, host, **and port**).
 * - Plain hostname entries match port-agnostically and for http/https, but not
 *   subdomains (`app.example.com` ≠ `sub.app.example.com`).
 * - `scheme://*` wildcards (rossa 0.1.5 fixed B2): `https://*` allows every
 *   https origin, `http://*` every http origin, and each rejects the other
 *   scheme. Non-web wildcards such as `moz-extension://*` still use the SDK's
 *   hostname-pattern path.
 * - Rejection is `403` + `application/json` + JSON-RPC error `-32000`; a
 *   present-but-unparseable Origin (`null`) fails with `Invalid Origin header`.
 * - A per-call `origin` overrides the decorator's options; passing it to a raw
 *   factory mount enables validation.
 * - Origin validation runs inside the MCP handler, so it happens **after**
 *   global `use(...)` guards but **before** method dispatch.
 */

import { describe, expect, test } from "bun:test";
import { Rossa, createGuard } from "rossa";
import {
  FixtureMcp,
  OriginMcp,
  factoryMcpApp,
  initializeParams,
  jsonRpc,
  mcpProbe,
  originMcpApp,
  resetMcpProbe,
  rpc,
} from "../fixtures/mcp-app";

const ORIGIN_PATH = "/origin-mcp";

/** POST `initialize` with an optional Origin header, returning the raw result. */
function withOrigin(app: Rossa, origin?: string, path = ORIGIN_PATH) {
  return rpc(app, jsonRpc(1, "initialize", initializeParams()), {
    path,
    ...(origin === undefined ? {} : { origin }),
  });
}

describe("no Origin header", () => {
  test("passes even when the decorator sets an allowlist", async () => {
    const app = originMcpApp();
    const res = await withOrigin(app);

    expect(res.status).toBe(200);
    expect(res.payload.result.serverInfo.name).toBe("OriginMcp");
  });
});

describe("exact origins", () => {
  test("allows an exact full origin from the decorator list", async () => {
    const app = originMcpApp();

    const https = await withOrigin(app, "https://allowed.example");
    expect(https.status).toBe(200);

    const localhost = await withOrigin(app, "http://localhost:3000");
    expect(localhost.status).toBe(200);
  });

  test("rejects the same host on a different port", async () => {
    const app = originMcpApp();
    const res = await withOrigin(app, "http://localhost:9999");

    expect(res.status).toBe(403);
    expect(res.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Invalid Origin: localhost" },
      id: null,
    });
  });

  test("rejects a disallowed origin with the SDK's 403 JSON-RPC body", async () => {
    const app = originMcpApp();
    const res = await withOrigin(app, "https://evil.example");

    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Invalid Origin: evil.example" },
      id: null,
    });
  });
});

describe("hostname and wildcard patterns", () => {
  test("treats a scheme-less option as a port-agnostic hostname", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "app.example.com" });

    expect((await withOrigin(app, "https://app.example.com")).status).toBe(200);
    expect((await withOrigin(app, "http://app.example.com:8123")).status).toBe(200);

    const sub = await withOrigin(app, "https://sub.app.example.com");
    expect(sub.status).toBe(403);
    expect(sub.payload.error.message).toBe("Invalid Origin: sub.app.example.com");
  });

  // 2026-11-23 — rossa 0.1.5 fixes B2 (`.ai/frameworks/rossa-bug.md`): Rossa
  // matches `http`/`https` scheme wildcards itself before delegating to the SDK,
  // so `https://*` now allows any https origin and rejects http (previously
  // both were 403). The old pins in this block were flipped with the fix.
  test("`https://*` allows any https origin and rejects http", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "https://*" });

    const https = await withOrigin(app, "https://anything.example");
    expect(https.status).toBe(200);

    const httpsPort = await withOrigin(app, "https://anything.example:8443");
    expect(httpsPort.status).toBe(200);

    const http = await withOrigin(app, "http://anything.example");
    expect(http.status).toBe(403);
    expect(http.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Invalid Origin: anything.example" },
      id: null,
    });
  });

  test("`http://*` is the inverse: any http origin, no https", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "http://*" });

    const http = await withOrigin(app, "http://anything.example:8123");
    expect(http.status).toBe(200);

    const https = await withOrigin(app, "https://anything.example");
    expect(https.status).toBe(403);
    expect(https.payload.error.message).toBe("Invalid Origin: anything.example");
  });

  test("scheme wildcards combine and keep non-web wildcards on the SDK path", async () => {
    const both = new Rossa();
    both.registerMCP(OriginMcp, { origin: ["https://*", "http://*"] });

    expect((await withOrigin(both, "https://anything.example")).status).toBe(200);
    expect((await withOrigin(both, "http://anything.example")).status).toBe(200);

    const extension = await withOrigin(both, "moz-extension://abc-123");
    expect(extension.status).toBe(403);

    const webOnly = new Rossa();
    webOnly.registerMCP(OriginMcp, { origin: "https://*" });
    const rejectedExtension = await withOrigin(webOnly, "moz-extension://abc-123");
    expect(rejectedExtension.status).toBe(403);
    expect(rejectedExtension.payload.error.message).toBe("Invalid Origin: abc-123");
  });

  test("a scheme wildcard alongside exact entries keeps scheme-only matching", async () => {
    // Combining a wildcard with an exact entry must not leak the wildcard across
    // schemes: https remains allowed, http stays rejected.
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: ["https://*", "https://exact.example"] });

    expect((await withOrigin(app, "https://other.example")).status).toBe(200);
    expect((await withOrigin(app, "https://exact.example")).status).toBe(200);
    expect((await withOrigin(app, "http://exact.example")).status).toBe(403);
  });

  test("a missing Origin still passes with a scheme wildcard (B2 regression)", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "https://*" });

    const res = await withOrigin(app);
    expect(res.status).toBe(200);
    expect(res.payload.result.serverInfo.name).toBe("OriginMcp");
  });

  test("no origin option disables validation entirely (B2 regression)", async () => {
    // `FixtureMcp` carries no decorator allowlist either, so this is the
    // "validate nothing" configuration.
    const app = new Rossa();
    app.registerMCP(FixtureMcp);

    expect((await withOrigin(app, "https://anything.example", "/mcp")).status).toBe(200);
    expect((await withOrigin(app, "http://anything.example", "/mcp")).status).toBe(200);
    expect((await withOrigin(app, "moz-extension://abc-123", "/mcp")).status).toBe(200);
  });

  test("non-http wildcards match every origin of that scheme", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "moz-extension://*" });

    const ext = await withOrigin(app, "moz-extension://abc-123");
    expect(ext.status).toBe(200);

    const https = await withOrigin(app, "https://allowed.example");
    expect(https.status).toBe(403);
  });

  test("a present-but-unparseable Origin is rejected", async () => {
    const app = originMcpApp();
    const res = await withOrigin(app, "null");

    expect(res.status).toBe(403);
    expect(res.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Invalid Origin header: null" },
      id: null,
    });
  });
});

describe("option precedence", () => {
  test("a per-call origin replaces the decorator allowlist", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "https://evil.example" });

    const wasAllowed = await withOrigin(app, "https://allowed.example");
    expect(wasAllowed.status).toBe(403);
    expect(wasAllowed.payload.error.message).toBe("Invalid Origin: allowed.example");

    const nowAllowed = await withOrigin(app, "https://evil.example");
    expect(nowAllowed.status).toBe(200);
  });

  test("a per-call origin enables validation on a raw factory mount", async () => {
    resetMcpProbe();
    const app = factoryMcpApp("/raw-mcp", { origin: ["https://only.example"] });

    const allowed = await withOrigin(app, "https://only.example", "/raw-mcp");
    expect(allowed.status).toBe(200);

    const rejected = await withOrigin(app, "https://other.example", "/raw-mcp");
    expect(rejected.status).toBe(403);
    expect(rejected.payload.error.message).toBe("Invalid Origin: other.example");
  });
});

describe("ordering", () => {
  test("a global use(...) guard runs before the MCP handler and wins", async () => {
    resetMcpProbe();
    const app = new Rossa();
    const blocker = createGuard(
      async (c) => c.res.status(418).json({ blocked: "guard" }),
      { id: "p12-mcp-guard", code: 418, message: "guard blocked" },
    )();
    app.use(blocker);
    app.registerMCP(FixtureMcp);

    const res = await rpc(app, jsonRpc(1, "tools/list"), { origin: "https://allowed.example" });

    expect(res.status).toBe(418);
    expect(res.payload).toEqual({ blocked: "guard" });
    // The MCP factory never ran, so the guard short-circuited the pipeline.
    expect(mcpProbe.builds).toHaveLength(0);
  });

  test("Origin validation precedes method dispatch", async () => {
    const app = new Rossa();
    app.registerMCP(OriginMcp, { origin: "https://allowed.example" });

    const res = await app.test(
      new Request(`http://localhost${ORIGIN_PATH}`, {
        method: "GET",
        headers: { origin: "https://evil.example" },
      }),
    );

    // A GET would be 405; the disallowed Origin is answered first.
    expect(res.status).toBe(403);
    expect((await res.json()).error.message).toBe("Invalid Origin: evil.example");
  });
});
