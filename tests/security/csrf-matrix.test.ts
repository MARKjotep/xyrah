/**
 * P6 — CSRF matrix across state-changing methods.
 *
 * Fixture: a cookie-gated route (`cookies("authed")`) plus `csrf()`, exposing
 * GET/POST/PUT/PATCH/DELETE. Verified against rossa@0.1.2:
 * - `csrf()` checks `x-csrf-token` against the `csrf_token` cookie on
 *   POST/PUT/PATCH/DELETE; GET is exempt (it is not in the guard's method list).
 * - Missing header, missing cookie, or a mismatch → 403
 *   `{ success: false, error: "CSRF Token Validation Failed" }`.
 * - The guard is stateless (double-submit cookie). Origin is not consulted and
 *   no token is rotated by the framework; rotating the cookie invalidates the
 *   old header value, which is the rotation contract applications must follow.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, cookies, csrf, ctx, route, use } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const CSRF_COOKIE = "csrf_token";
const CSRF_HEADER = "x-csrf-token";
const AUTH_COOKIE = "authed=1";

@route("/account")
@use(cookies("authed"), csrf())
class AccountRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, method: "GET" });
  }

  post(c: ctx): Response {
    return c.res.json({ ok: true, method: "POST" });
  }

  put(c: ctx): Response {
    return c.res.json({ ok: true, method: "PUT" });
  }

  patch(c: ctx): Response {
    return c.res.json({ ok: true, method: "PATCH" });
  }

  delete(c: ctx): Response {
    return c.res.json({ ok: true, method: "DELETE" });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(AccountRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

const STATE_CHANGING = ["POST", "PUT", "PATCH", "DELETE"] as const;

function authed(token?: string): Record<string, string> {
  const cookie = token ? `${AUTH_COOKIE}; ${CSRF_COOKIE}=${token}` : AUTH_COOKIE;
  return { cookie };
}

describe("GET is exempt", () => {
  test("GET with the auth cookie and no CSRF token succeeds", async () => {
    const res = await client.get("/account", { headers: authed() });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, method: "GET" });
  });
});

describe("state-changing methods", () => {
  for (const method of STATE_CHANGING) {
    test(`${method} without a token is rejected with 403`, async () => {
      const res = await client.request(method, "/account", { headers: authed() });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        success: false,
        error: "CSRF Token Validation Failed",
      });
    });

    test(`${method} with a foreign Origin but no token is rejected`, async () => {
      const res = await client.request(method, "/account", {
        headers: { ...authed(), origin: "https://evil.test" },
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        success: false,
        error: "CSRF Token Validation Failed",
      });
    });

    test(`${method} with a mismatched header/cookie pair is rejected`, async () => {
      const res = await client.request(method, "/account", {
        headers: {
          cookie: `${AUTH_COOKIE}; ${CSRF_COOKIE}=cookie-token`,
          [CSRF_HEADER]: "header-token",
        },
      });
      expect(res.status).toBe(403);
    });

    test(`${method} with a matching token passes`, async () => {
      const res = await client.request(method, "/account", {
        headers: {
          cookie: `${AUTH_COOKIE}; ${CSRF_COOKIE}=token-1`,
          [CSRF_HEADER]: "token-1",
          origin: "https://evil.test",
        },
      });
      // Origin is not part of the double-submit contract; the matching pair wins.
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, method });
    });
  }
});

describe("token rotation", () => {
  test("rotating the cookie invalidates the previous token value", async () => {
    const staleHeader = await client.post("/account", undefined, {
      headers: {
        cookie: `${AUTH_COOKIE}; ${CSRF_COOKIE}=old-token`,
        [CSRF_HEADER]: "old-token",
      },
    });
    expect(staleHeader.status).toBe(200);

    const rotated = await client.post("/account", undefined, {
      headers: {
        cookie: `${AUTH_COOKIE}; ${CSRF_COOKIE}=new-token`,
        [CSRF_HEADER]: "old-token",
      },
    });
    expect(rotated.status).toBe(403);

    const fresh = await client.post("/account", undefined, {
      headers: {
        cookie: `${AUTH_COOKIE}; ${CSRF_COOKIE}=new-token`,
        [CSRF_HEADER]: "new-token",
      },
    });
    expect(fresh.status).toBe(200);
  });
});
