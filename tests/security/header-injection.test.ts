/**
 * P6 / rossa 0.1.3 — CRLF / header-injection probes.
 *
 * Verified against rossa@0.1.3 / Bun 1.4:
 * - `%0d%0a` in the path is not decoded into a header; Bun answers 400/404.
 * - `%0d%0a` in the query reaches `ctx.query` as literal control characters;
 *   reflecting that text into a JSON body keeps it as data, and reflecting it
 *   into a response header now yields a **sanitized** value instead of a
 *   builder-poisoning TypeError (0.1.3, `rossa-bug.md` B2 fixed). The response
 *   arrives normally, `errorHandler()` is not needed, and the connection stays
 *   usable.
 * - No probe produces a response header named `x-injected` or a forged
 *   `Set-Cookie`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, errorHandler, route, security, use } from "rossa";
import { makeClient, type ClientResponse, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

@route("/echo")
@use(security())
class EchoRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({
      ok: true,
      path: c.req.path,
      q: c.req.query.q ?? null,
      value: c.req.query.v ?? null,
    });
  }
}

@route("/plain")
class PlainRoute extends Methods {
  get(c: ctx): Response {
    return c.res.text("plain");
  }
}

/**
 * Reflects user data into a response header on purpose. In 0.1.3 the invalid
 * value is sanitized on write/assembly, so the response is delivered and the
 * connection survives; before the fix this attempt poisoned `res._headers` and
 * dropped the connection.
 */
@route("/echo-header")
@use(errorHandler())
class EchoHeaderRoute extends Methods {
  get(c: ctx): Response {
    c.res.header({ "X-Echo": String(c.req.query.v ?? "") });
    return c.res.json({ ok: true });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(EchoRoute, PlainRoute, EchoHeaderRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

const PAYLOADS = [
  "a%0d%0aX-Injected:%201",
  "a%0dX-Injected:%201",
  "a%0aX-Injected:%201",
  "%0d%0aSet-Cookie:%20sid=forged",
  "%0a%0aHTTP/1.1%20200%20OK",
  "a%250d%250aX-Injected:%201",
];

function assertNoInjection(res: ClientResponse, probe: string): void {
  expect(res.headers.get("x-injected"), `${probe} injected a header`).toBeNull();
  for (const [name, value] of res.headers) {
    expect(name, `${probe} injected a header name`).not.toContain("x-injected");
    expect(value, `${probe} emitted a raw CR/LF in a header`).not.toMatch(/[\r\n]/);
  }
  expect(res.setCookies, `${probe} injected a cookie`).toEqual([]);
}

describe("CRLF in the request path", () => {
  for (const payload of PAYLOADS) {
    test(`path /plain?${payload}`, async () => {
      const res = await client.get(`/plain%0d%0aX-Injected:%201?q=${payload}`);
      expect([200, 400, 404]).toContain(res.status);
      assertNoInjection(res, payload);
    });
  }
});

describe("CRLF in the query string", () => {
  for (const payload of PAYLOADS) {
    test(`query ${JSON.stringify(payload)}`, async () => {
      const res = await client.get(`/echo?q=${payload}&v=${payload}`);
      expect([200, 400, 404]).toContain(res.status);
      assertNoInjection(res, payload);
    });
  }

  test("hostile query text stays inside the JSON body, never in headers", async () => {
    const res = await client.get("/echo?q=%0d%0aX-Injected:%201");
    expect(res.status).toBe(200);
    assertNoInjection(res, "body echo");
    const body = (await res.json()) as { q: string };
    expect(body.q).toContain("X-Injected");
    expect(body.q).toContain("\r\n");
    // The control characters are data, not protocol framing.
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  test("request header names from the query are not reflected", async () => {
    const res = await client.get(
      "/echo?name=x-injected&value=1&q=%0d%0aX-Injected:%201",
    );
    expect([200, 400, 404]).toContain(res.status);
    assertNoInjection(res, "query header name");
  });
});

describe("invalid values in reflected response headers", () => {
  const CASES = [
    { payload: "a%0d%0aX-Injected:%201", echoed: "aX-Injected: 1" },
    { payload: "a%0dX-Injected:%201", echoed: "aX-Injected: 1" },
    { payload: "a%0aX-Injected:%201", echoed: "aX-Injected: 1" },
    { payload: "%0d%0aSet-Cookie:%20sid=forged", echoed: "Set-Cookie: sid=forged" },
    { payload: "%00null", echoed: "null" },
  ] as const;

  for (const { payload, echoed } of CASES) {
    test(`sanitizes ${JSON.stringify(payload)} instead of dropping the connection`, async () => {
      const res = await client.get(`/echo-header?v=${payload}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(res.headers.get("x-echo")).toBe(echoed);
      expect(res.headers.get("x-injected")).toBeNull();
      expect(res.setCookies).toEqual([]);
      for (const [name, value] of res.headers) {
        expect(name).not.toContain("x-injected");
        expect(value).not.toMatch(/[\r\n\u0000]/);
      }

      // The connection and server stay usable after the hostile value.
      const after = await client.get("/plain");
      expect(after.status).toBe(200);
      expect(await after.text()).toBe("plain");
    });
  }
});

describe("resilience", () => {
  test("the server still serves normal requests after the sweep", async () => {
    const res = await client.get("/plain");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("plain");
  });
});
