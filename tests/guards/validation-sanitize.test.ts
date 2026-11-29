/**
 * P2 inventory: `validateQuery`, `validateForm`, `validateUrl`, `sanitize`.
 *
 * Runtime facts (rossa@0.1.2):
 * - validateQuery/validateForm replace `ctx.query` / `ctx.form` with the
 *   schema output (unknown keys stripped, coercions applied) and return 400
 *   with joined issue messages.
 * - validateUrl: > maxUrlLength → 414; a disallowed query key → 400. B6 fixed:
 *   path-traversal markers in the **query string** (raw or percent-encoded)
 *   are now rejected with 400, matching the pathname check.
 * - sanitize escapes `& < > " '` by default in ctx.query/ctx.form/ctx.body
 *   (and req._json); `{ query: false }` leaves that target raw; a custom
 *   `sanitizeString` replaces the default escaper.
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

describe("validateQuery", () => {
  test("accepts and coerces query parameters", async () => {
    const res = await client.get("/guard/validate-query?q=hello&n=5");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "validateQuery",
      query: { q: "hello", n: 5 },
    });
  });

  test("rejects a non-numeric coercion", async () => {
    const res = await client.get("/guard/validate-query?q=hello&n=abc");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "Query Validation Error: 'n' must be a number",
    });
  });

  test("rejects a missing required field", async () => {
    const res = await client.get("/guard/validate-query?n=5");
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("'q' is required");
  });
});

describe("validateForm", () => {
  test("accepts valid form fields", async () => {
    const res = await client.post(
      "/guard/validate-form",
      new URLSearchParams({ name: "ada", age: "36" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "validateForm",
      form: { name: "ada", age: 36 },
    });
  });

  test("rejects invalid fields with joined messages", async () => {
    const res = await client.post(
      "/guard/validate-form",
      new URLSearchParams({ name: "a", age: "x" }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toContain("'name' must have at least 2 characters");
    expect(body.error).toContain("'age' must be a number");
  });
});

describe("validateUrl", () => {
  test("accepts a normal URL", async () => {
    const res = await client.get("/guard/validate-url?ok=1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "validateUrl" });
  });

  test("rejects a disallowed query key", async () => {
    const res = await client.get("/guard/validate-url?bad=1");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "Forbidden query parameter: 'bad'",
    });
  });

  test("rejects path traversal in the query string (B6)", async () => {
    for (const query of ["next=../..", "next=..%2F..", "next=%2e%2e%2fetc"]) {
      const res = await client.get(`/guard/validate-url?${query}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        success: false,
        error: "Path traversal attempt detected in URL.",
      });
    }
  });

  test("rejects an over-long URL with 414", async () => {
    const res = await client.get(`/guard/validate-url?long=${"a".repeat(300)}`);
    expect(res.status).toBe(414);
    expect(((await res.json()) as { error: string }).error.startsWith("URI Too Long")).toBe(
      true,
    );
  });
});

describe("sanitize", () => {
  test("escapes query strings by default", async () => {
    const res = await client.get(`/guard/sanitize/query?q=${encodeURIComponent("<b>x</b>")}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "sanitize",
      query: { q: "&lt;b&gt;x&lt;/b&gt;" },
    });
  });

  test("leaves query raw when { query: false }", async () => {
    const res = await client.get(
      `/guard/sanitize/query-raw?q=${encodeURIComponent("<b>x</b>")}`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "sanitize",
      query: { q: "<b>x</b>" },
    });
  });

  test("escapes url-encoded form fields", async () => {
    const res = await client.post(
      "/guard/sanitize/form",
      new URLSearchParams({ a: `<b>"x"&'y'</b>` }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "sanitize",
      form: { a: "&lt;b&gt;&quot;x&quot;&amp;&#x27;y&#x27;&lt;/b&gt;" },
    });
  });

  test("escapes parsed JSON body strings populated by keys()", async () => {
    const res = await client.post("/guard/sanitize/body", { text: "<i>x</i>", n: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "sanitize",
      body: { text: "&lt;i&gt;x&lt;/i&gt;", n: 1 },
    });
  });

  test("uses a provided sanitizeString instead of the default escaper", async () => {
    const res = await client.get(
      `/guard/sanitize/custom?q=${encodeURIComponent("<i>x</i>")}`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "sanitize",
      query: { q: "[<i>x</i>]" },
    });
  });
});
