/**
 * P2 inventory: `createGuard`, `use` (class vs method decorator), global
 * `app.use` ordering, the method matrix, and `:param` segment matching.
 *
 * Observed (rossa@0.1.1):
 * - `createGuard(handler, defaults)` returns a factory; the actual middleware
 *   is obtained by calling it: `customGuard(options)`. Registering the factory
 *   itself makes every request fail with "guard factory not invoked".
 * - `app.use` **prepends**: the last global guard registered runs first.
 * - Class-level `@use` guards every implemented method; method-level `@use`
 *   guards only that method.
 * - `OPTIONS` is answered by the base `Methods.options()` implementation
 *   (204 + `Allow`), not 404 as the plan assumed. Unimplemented `HEAD`/`POST`
 *   still fall through to 404.
 * - `:param` matches one segment: `/guard/param/abc` is captured, an extra
 *   `/def` is not.
 * - B3 fixed (rossa@0.1.2): per-call `overrideConfig` wins over the factory
 *   defaults for `code`, `message`, and `headers`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { apiApp } from "../fixtures/api-app";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  server = await startServer(apiApp());
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

describe("createGuard", () => {
  test("accepts when the custom check passes", async () => {
    const res = await client.get("/guard/custom/accept", {
      headers: { "x-custom": "yes" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "createGuard",
      accepted: true,
    });
  });

  test("rejects with the configured status and message", async () => {
    const res = await client.get("/guard/custom/reject");
    expect(res.status).toBe(418);
    expect(await res.json()).toEqual({
      success: false,
      error: "Custom guard rejected",
    });
  });

  test("per-call override wins for code and message", async () => {
    const res = await client.get("/guard/custom/override");
    // B3 regression: default code 418, per-call code 451 wins.
    expect(res.status).toBe(451);
    expect(await res.json()).toEqual({
      success: false,
      error: "Override message",
    });
  });
});

describe("use decorator scope", () => {
  test("class-level @use guards every implemented method", async () => {
    for (const method of ["GET", "POST"]) {
      const missing = await client.request(method, "/guard/use/class");
      expect(missing.status).toBe(401);
      expect(await missing.json()).toEqual({
        success: false,
        error: "Missing required x-class-guard property.",
      });

      const allowed = await client.request(method, "/guard/use/class", {
        headers: { "x-class-guard": "1" },
      });
      expect(allowed.status).toBe(200);
    }
  });

  test("method-level @use guards only that method", async () => {
    const getMissing = await client.get("/guard/use/method");
    expect(getMissing.status).toBe(401);

    const getAllowed = await client.get("/guard/use/method", {
      headers: { "x-method-guard": "1" },
    });
    expect(getAllowed.status).toBe(200);

    const postUnGuarded = await client.post("/guard/use/method", {});
    expect(postUnGuarded.status).toBe(200);
    expect(await postUnGuarded.json()).toEqual({
      ok: true,
      guard: "use",
      scope: "method",
      method: "POST",
    });
  });
});

describe("global guard ordering", () => {
  test("app.use prepends: the later registration executes first", async () => {
    const res = await client.get("/guard/order");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "use",
      order: ["second-registered", "first-registered"],
    });
  });
});

describe("method matrix", () => {
  test("GET is implemented", async () => {
    const res = await client.get("/guard/method/get-only");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "Methods", method: "GET" });
  });

  test("OPTIONS is handled by the base Methods class with Allow", async () => {
    const res = await client.request("OPTIONS", "/guard/method/get-only");
    expect(res.status).toBe(204);
    const allow = res.headers.get("allow") ?? "";
    expect(allow).toContain("GET");
    expect(allow).toContain("OPTIONS");
  });

  test("HEAD and unimplemented methods fall through to 404", async () => {
    for (const method of ["HEAD", "POST", "PUT", "DELETE", "PATCH"]) {
      const res = await client.request(method, "/guard/method/get-only");
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    }
  });
});

describe(":param segment matching", () => {
  test("captures a single path segment, including a trailing slash", async () => {
    for (const path of ["/guard/param/abc", "/guard/param/abc/"]) {
      const res = await client.get(path);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, guard: "Methods", id: "abc" });
    }
  });

  test("does not capture across a slash", async () => {
    const res = await client.get("/guard/param/abc/def");
    expect(res.status).toBe(404);
  });
});
