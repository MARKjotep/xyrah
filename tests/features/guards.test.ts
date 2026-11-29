/**
 * Features 2–5 and 7 — guard error config, CORS on errors, strict
 * `urlencoded`, unified `ctx.body`, and query-aware `validateUrl`.
 *
 * Every assertion runs against a real HTTP server started from
 * `makeGuardsApp()`, so it covers the decorator/guard pipeline rather than a
 * hand-called guard function.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import { makeGuardsApp } from "./ossa-fixture";

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  server = await startServer(makeGuardsApp());
  client = makeClient(server.url);
});

afterAll(async () => {
  if (server) await server.close();
});

async function jsonBody(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("per-call guard error config wins", () => {
  test("override code/message win while default headers still merge", async () => {
    const res = await client.get("/guard/custom/override");

    expect(res.status).toBe(451);
    expect(res.headers.get("x-factory")).toBe("1");
    expect(res.headers.get("x-override")).toBe("1");
    expect(await jsonBody(res)).toEqual({ success: false, error: "teapot" });
  });

  test("omitting the override keeps the factory default", async () => {
    const res = await client.get("/guard/custom/default");

    expect(res.status).toBe(403);
    expect(res.headers.get("x-factory")).toBe("1");
    expect(res.headers.get("x-override")).toBeNull();
    expect(await jsonBody(res)).toEqual({ success: false, error: "deny-default" });
  });

  test("a code-only override keeps the default message and headers", async () => {
    const res = await client.get("/guard/custom/code-only");

    expect(res.status).toBe(409);
    expect(res.headers.get("x-factory")).toBe("1");
    expect(await jsonBody(res)).toEqual({ success: false, error: "deny-default" });
  });
});

describe("opt-in CORS on error responses", () => {
  test("a CORS rejection for a non-allowlisted origin has no wildcard grant", async () => {
    const res = await client.get("/guard/cors", { headers: { origin: "http://evil.test" } });

    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    // Existing body and status are unchanged by the header change.
    expect(await jsonBody(res)).toEqual({
      success: false,
      error: "CORS Origin Not Allowed",
    });
  });

  test("an explicit Access-Control-Allow-Origin in the guard config is emitted", async () => {
    const res = await client.get("/guard/custom/cors-header");

    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://allowed.test");
  });

  test("allowed cross-origin requests still receive the cors guard grant", async () => {
    const res = await client.get("/guard/cors", {
      headers: { origin: "http://allowed.test" },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://allowed.test");
  });
});

describe("strict urlencoded parsing", () => {
  test("lenient (default) mode keeps malformed percent-encoding verbatim", async () => {
    const res = await client.post(
      "/form/urlencoded/lenient",
      "a=%ZZ&b=%&c=x%00y",
      { headers: { "content-type": "application/x-www-form-urlencoded" } },
    );

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({
      form: { a: "%ZZ", b: "%", c: "x\u0000y" },
    });
  });

  for (const [label, raw] of [
    ["%ZZ", "a=%ZZ"],
    ["bare %", "a=%"],
    ["NUL byte", "a=x%00y"],
  ] as const) {
    test(`strict mode rejects ${label} with the guard default 400`, async () => {
      const res = await client.post("/form/urlencoded/strict", raw, {
        headers: { "content-type": "application/x-www-form-urlencoded" },
      });

      expect(res.status).toBe(400);
      expect(await jsonBody(res)).toEqual({
        success: false,
        error: "Invalid URL-encoded form data",
      });
    });
  }

  test("strict failures use the per-call rejection config", async () => {
    const res = await client.post("/form/urlencoded/strict/custom", "a=%ZZ", {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });

    expect(res.status).toBe(422);
    expect(await jsonBody(res)).toEqual({ success: false, error: "Bad form" });
  });

  test("strict mode accepts valid form data and populates ctx.form", async () => {
    const res = await client.post("/form/urlencoded/strict", "a=1&b=two", {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({ form: { a: "1", b: "two" } });
  });
});

describe("unify parsed-body placement", () => {
  test("json(schema) populates ctx.body and keeps ctx.req._json", async () => {
    const payload = { name: "Ada", age: 36 };
    const res = await client.post("/body/json", payload);

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({ body: payload, legacy: payload });
  });

  test("keys([...]) still populates ctx.body", async () => {
    const payload = { name: "Grace" };
    const res = await client.post("/body/keys", payload);

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({ body: payload });
  });

  test("json(schema) still rejects a body that fails the schema", async () => {
    const res = await client.post("/body/json", { name: 42 });

    expect(res.status).toBe(400);
    expect((await jsonBody(res)).success).toBe(false);
  });
});

describe("query-aware validateUrl", () => {
  test("a traversal sequence in the query is rejected by default", async () => {
    const res = await client.get("/url/validate?x=../etc/passwd");

    expect(res.status).toBe(400);
    expect(await jsonBody(res)).toEqual({
      success: false,
      error: "Path traversal attempt detected in URL.",
    });
  });

  test("an encoded traversal sequence in the query is rejected", async () => {
    const res = await client.get("/url/validate?x=%2e%2e%2fetc");

    expect(res.status).toBe(400);
    expect((await jsonBody(res)).error).toBe("Path traversal attempt detected in URL.");
  });

  test("NUL bytes in the query are rejected", async () => {
    const res = await client.get("/url/validate?x=a%00b");

    expect(res.status).toBe(400);
    expect((await jsonBody(res)).error).toBe("Null byte injection detected in URL.");
  });

  test("normal query strings still pass", async () => {
    const res = await client.get("/url/validate?q=hello&page=2");

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({ ok: true, url: "/url/validate" });
  });

  test("sanitizePaths:false opts out of traversal checks", async () => {
    const res = await client.get("/url/validate/off?x=../etc");

    expect(res.status).toBe(200);
    expect(await jsonBody(res)).toEqual({ ok: true });
  });

  test("the existing over-length 414 path is unchanged", async () => {
    const res = await client.get(`/url/validate/limited?q=${"a".repeat(20)}`);

    expect(res.status).toBe(414);
    expect((await jsonBody(res)).error).toContain("Query string too long");
  });

  test("existing disallowed-key rejection is unchanged", async () => {
    const res = await client.get("/url/validate/keys?bad=1");

    expect(res.status).toBe(400);
    expect((await jsonBody(res)).error).toBe("Forbidden query parameter: 'bad'");
  });
});
