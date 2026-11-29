/**
 * P2 inventory: `csrf` and `cors`.
 *
 * Runtime facts (rossa@0.1.2):
 * - csrf compares a header (default `x-csrf-token`) against the `csrf_token`
 *   cookie; state-changing methods are POST/PUT/PATCH/DELETE, GET is exempt.
 * - cors reflects an allowlisted origin and sets `Vary: Origin`; an unlisted
 *   origin gets 403. B4 fixed: `sendError` no longer adds a wildcard
 *   `Access-Control-Allow-Origin`, so the rejection carries no ACAO header and
 *   is not readable from the caller's origin.
 * - OPTIONS is implemented by the base `Methods.options()` handler, so
 *   preflight returns 204 with an `Allow` header after the cors guard runs.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CSRF_COOKIE, apiApp } from "../fixtures/api-app";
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

describe("csrf", () => {
  test("GET is exempt", async () => {
    const res = await client.get("/guard/csrf");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "csrf", method: "GET" });
  });

  test("POST without a token is rejected", async () => {
    const res = await client.post("/guard/csrf", {});
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      success: false,
      error: "CSRF Token Validation Failed",
    });
  });

  test("POST with header and cookie mismatches is rejected", async () => {
    const headerOnly = await client.post("/guard/csrf", {}, {
      headers: { "x-csrf-token": "token-a" },
    });
    expect(headerOnly.status).toBe(403);

    const cookieOnly = await client.post("/guard/csrf", {}, {
      headers: { cookie: `${CSRF_COOKIE}=token-a` },
    });
    expect(cookieOnly.status).toBe(403);

    const mismatch = await client.post("/guard/csrf", {}, {
      headers: { "x-csrf-token": "token-b", cookie: `${CSRF_COOKIE}=token-a` },
    });
    expect(mismatch.status).toBe(403);
  });

  test("POST bearing a matching header and cookie is accepted", async () => {
    const res = await client.post("/guard/csrf", {}, {
      headers: { "x-csrf-token": "token-a", cookie: `${CSRF_COOKIE}=token-a` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "csrf", method: "POST" });
  });
});

describe("cors", () => {
  const ALLOWED = "http://allowed.test";

  test("preflight (OPTIONS) returns allow headers for an allowlisted origin", async () => {
    const res = await client.request("OPTIONS", "/guard/cors", {
      headers: { origin: ALLOWED, "access-control-request-method": "GET" },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ALLOWED);
    expect(res.headers.get("access-control-allow-headers")).toBe("x-test");
    expect(res.headers.get("access-control-allow-methods")).toBe("GET, POST");
    expect(res.headers.get("access-control-max-age")).toBe("60");
    expect(res.headers.get("vary")).toBe("Origin");
    expect(res.headers.get("allow")).toContain("GET");
    expect(res.headers.get("allow")).toContain("OPTIONS");
    expect(await res.text()).toBe("");
  });

  test("accepts an allowlisted origin on a normal request", async () => {
    const res = await client.get("/guard/cors", { headers: { origin: ALLOWED } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ALLOWED);
    expect(res.headers.get("vary")).toBe("Origin");
  });

  test("rejects an unlisted origin without reflecting it", async () => {
    const res = await client.get("/guard/cors", {
      headers: { origin: "http://evil.test" },
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      success: false,
      error: "CORS Origin Not Allowed",
    });
    // B4 regression: no wildcard (and no reflected origin) on guard rejections.
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("does not emit CORS headers when the request has no Origin", async () => {
    const res = await client.get("/guard/cors");
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
