/**
 * P2 inventory: `security` and `errorHandler`.
 *
 * Observed (rossa@0.1.1):
 * - `security()` adds exactly `Referrer-Policy`, `X-Content-Type-Options`, and
 *   `X-Frame-Options` by default; CSP/HSTS are opt-in. `false` removes a header.
 * - `errorHandler` catches a thrown handler error and returns **text/plain**
 *   `Internal Server Error` (via `res.error`) — not JSON as the plan guessed —
 *   with no stack, error message, or absolute path in the body.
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

describe("security", () => {
  test("captures the exact default header set", async () => {
    const res = await client.get("/guard/security");
    expect(res.status).toBe(200);
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");

    // Opt-in headers stay absent unless configured.
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("strict-transport-security")).toBeNull();
    expect(res.headers.get("cross-origin-opener-policy")).toBeNull();
    expect(res.headers.get("permissions-policy")).toBeNull();
  });

  test("adds configured headers and removes disabled ones", async () => {
    const res = await client.get("/guard/security/custom");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(res.headers.get("strict-transport-security")).toBe("max-age=60");
    expect(res.headers.get("x-frame-options")).toBeNull();
    // Defaults that were not disabled are still applied.
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("errorHandler", () => {
  test("passes non-throwing handlers through untouched", async () => {
    const res = await client.get("/guard/error-handler/pass");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "errorHandler" });
  });

  test("turns a thrown error into a safe response without stack or paths", async () => {
    const res = await client.get("/guard/error-handler/throw");
    expect(res.status).toBe(500);
    expect((res.headers.get("content-type") ?? "").startsWith("text/plain")).toBe(true);

    const body = await res.text();
    expect(body).toBe("Internal Server Error");
    expect(body).not.toContain("boom");
    expect(body).not.toContain("/private/var");
    expect(body).not.toContain("at ");
    expect(body).not.toContain("Error:");
  });
});
