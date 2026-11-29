/**
 * P6 — redirect targets.
 *
 * Verified against rossa@0.1.4:
 * - `res.redirect(target)` is safe by default: off-origin targets (absolute,
 *   protocol-relative, backslash, `javascript:`/`data:`, encoded authority)
 *   answer `400 {"success":false,"error":"Invalid redirect target"}` with no
 *   `Location`. `res.redirectLocal(url)` and the exported
 *   `isLocalRedirectTarget(url)` share the same validation logic.
 * - Bare relatives are normalized to origin-relative form: `dashboard` →
 *   `/dashboard`, `?q=1` → `/?q=1` (rossa 0.1.3 rejected them).
 * - Control characters (CR/LF/NUL) make a target invalid rather than being
 *   stripped from `Location`, so header injection is impossible by rejection.
 *
 * Both fixtures pin the same 0.1.4 contract: `/go/raw` exercises the default
 * `redirect`, `/go/local` the `redirectLocal` alias.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, route } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const INVALID_TARGET = { success: false, error: "Invalid redirect target" } as const;

@route("/go/raw")
class RawRedirectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.redirect(String(c.req.query.to ?? "/"));
  }
}

@route("/go/local")
class LocalRedirectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.redirectLocal(String(c.req.query.to ?? ""));
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(RawRedirectRoute, LocalRedirectRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

const EXTERNAL_TARGETS = [
  "https://evil.test",
  "http://evil.test/path",
  "//evil.test",
  "///evil.test",
  "\\\\evil.test",
  "javascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "/%2f%2fevil.test",
  "/%252f%252fevil.test",
  "%0d%0aLocation:%20https://evil.test",
];

/** Targets the safe API still refuses: empty or whitespace-padded input. */
const INVALID_NON_ROOTED_TARGETS = ["", "   "];

/** Bare relatives rossa 0.1.4 normalizes to origin-relative form. */
const NORMALIZED_TARGETS: Array<[target: string, location: string]> = [
  ["dashboard", "/dashboard"],
  ["?q=1", "/?q=1"],
];

describe("res.redirect raw contract", () => {
  test("relative targets work", async () => {
    const res = await client.get("/go/raw?to=%2Fdashboard");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/dashboard");
  });

  test("raw redirect rejects external targets (safe by default)", async () => {
    const res = await client.get("/go/raw?to=https%3A%2F%2Fevil.test");
    // rossa 0.1.4: `res.redirect` no longer forwards off-origin targets verbatim.
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.json()).toEqual(INVALID_TARGET);
  });

  test("control characters in the target are rejected, not stripped", async () => {
    for (const payload of [
      "a%0D%0AX-Injected%3A%201",
      "%0D%0ALocation%3A%20https%3A%2F%2Fevil.test",
      "%0A%0AHTTP%2F1.1%20200%20OK",
    ]) {
      const res = await client.get(`/go/raw?to=${payload}`);
      // rossa 0.1.4: control characters invalidate the target (0.1.3 forwarded it sanitized).
      expect(res.status, payload).toBe(400);
      expect(res.headers.get("location"), payload).toBeNull();
      expect(res.headers.get("x-injected"), payload).toBeNull();
      expect(await res.json(), payload).toEqual(INVALID_TARGET);
    }
  });
});

describe("res.redirectLocal safe API", () => {
  test("allows origin-relative targets", async () => {
    for (const target of ["/dashboard", "/account?id=1&tab=prefs", "/"]) {
      const res = await client.get(`/go/local?to=${encodeURIComponent(target)}`);
      expect(res.status, target).toBe(302);
      expect(res.headers.get("location")).toBe(target);
    }
  });

  for (const target of [...EXTERNAL_TARGETS, ...INVALID_NON_ROOTED_TARGETS]) {
    test(`rejects ${JSON.stringify(target)}`, async () => {
      const res = await client.get(`/go/local?to=${encodeURIComponent(target)}`);
      expect(res.status).toBe(400);
      expect(res.headers.get("location")).toBeNull();
      expect(await res.json()).toEqual(INVALID_TARGET);
    });
  }

  for (const [target, location] of NORMALIZED_TARGETS) {
    test(`normalizes ${JSON.stringify(target)} to ${location}`, async () => {
      const res = await client.get(`/go/local?to=${encodeURIComponent(target)}`);
      // rossa 0.1.4: bare relatives are normalized instead of rejected (0.1.3 answered 400).
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(location);
    });
  }

  test("a missing target is rejected", async () => {
    const res = await client.get("/go/local");
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.json()).toEqual(INVALID_TARGET);
  });
});
