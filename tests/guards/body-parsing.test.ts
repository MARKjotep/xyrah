/**
 * P2 inventory: `json`, `keys`, `contentType`, `multipart`, `urlencoded`,
 * `cookies`.
 *
 * Runtime facts (rossa@0.1.2):
 * - `json(schema)` stores the schema output on both `ctx.req._json` and
 *   `ctx.body` (0.1.2 feature). `keys([...])` also populates `ctx.body`.
 * - `multipart()` preserves the uploaded `File.type` (B5 fixed); a part sent as
 *   `application/octet-stream` reaches the handler with that exact MIME type.
 * - `urlencoded()` has **no observed reject path**: malformed percent-encoding
 *   (`%ZZ`, bare `%`) and NUL bytes are accepted verbatim. Only multipart with
 *   a bad boundary rejects.
 * - `cookies(name)` only checks presence; `ctx.req.cookies` is a `Map` parsed
 *   from the Cookie header. Malformed segments become `name -> ""`, duplicate
 *   `=` is preserved in the value, and an empty name is stored as `""`.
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

describe("json", () => {
  test("accepts a schema-valid object, strips unknown keys, and sets body plus req._json", async () => {
    const res = await client.post("/guard/json", {
      name: "ada",
      age: 36,
      extra: "stripped",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "json",
      body: { name: "ada", age: 36 },
      parsed: { name: "ada", age: 36 },
    });
  });

  test("rejects schema-invalid input with issue details", async () => {
    const res = await client.post("/guard/json", { name: 5 });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error.startsWith("Validation failed:")).toBe(true);
    expect(body.error).toContain("'name' must be a string");
  });

  test("rejects wrong content type, invalid syntax, and an empty body", async () => {
    const wrongType = await client.post("/guard/json", "{}", {
      headers: { "content-type": "text/plain" },
    });
    expect(wrongType.status).toBe(415);

    const badSyntax = await client.post("/guard/json", "{not json", {
      headers: { "content-type": "application/json" },
    });
    expect(badSyntax.status).toBe(400);
    expect(
      ((await badSyntax.json()) as { error: string }).error.startsWith("Invalid JSON syntax:"),
    ).toBe(true);

    const empty = await client.post("/guard/json", "", {
      headers: { "content-type": "application/json" },
    });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({
      success: false,
      error: "Request body cannot be empty",
    });
  });
});

describe("keys", () => {
  test("accepts when required keys exist and stores the parsed body on ctx.body", async () => {
    const res = await client.post("/guard/keys", { name: "ada", other: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "keys",
      body: { name: "ada", other: 1 },
    });
  });

  test("rejects a missing key and names it", async () => {
    const res = await client.post("/guard/keys", { other: 1 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "Missing required fields: name",
    });
  });

  test("rejects a non-object JSON body", async () => {
    const res = await client.post("/guard/keys", [1, 2, 3]);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "JSON body must be an object",
    });
  });
});

describe("contentType", () => {
  test("accepts both configured MIME types, ignoring parameters", async () => {
    for (const contentType of ["application/json", "application/vnd.test+json; charset=utf-8"]) {
      const res = await client.post("/guard/content-type", "{}", {
        headers: { "content-type": contentType },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, guard: "contentType" });
    }
  });

  test("rejects an unconfigured or missing content type with 415", async () => {
    const wrong = await client.post("/guard/content-type", "x", {
      headers: { "content-type": "text/plain" },
    });
    expect(wrong.status).toBe(415);
    expect(await wrong.json()).toEqual({
      success: false,
      error: "Unsupported Media Type. The request Content-Type is invalid or missing.",
    });

    const missing = await client.post("/guard/content-type");
    expect(missing.status).toBe(415);
  });
});

describe("multipart", () => {
  test("parses fields and a binary file roundtrip", async () => {
    const bytes = new Uint8Array([0, 1, 2, 255]);
    const form = new FormData();
    form.set("title", "hello");
    form.set("file", new File([bytes], "bin.dat", { type: "application/octet-stream" }));

    const res = await client.post("/guard/multipart", form);
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      ok: boolean;
      guard: string;
      form: Record<string, any>;
    };
    expect(body.ok).toBe(true);
    expect(body.guard).toBe("multipart");
    expect(body.form.title).toBe("hello");
    expect(body.form.file.file).toBe("bin.dat");
    expect(body.form.file.size).toBe(bytes.byteLength);
    expect(body.form.file.bytes).toEqual([0, 1, 2, 255]);
    // B5 regression: the declared part MIME type survives parsing.
    expect(body.form.file.type).toBe("application/octet-stream");
  });

  test("rejects malformed multipart data with 400", async () => {
    const res = await client.post("/guard/multipart", "garbage", {
      headers: { "content-type": "multipart/form-data; boundary=nope" },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: "Invalid multipart form data",
    });
  });
});

describe("urlencoded", () => {
  test("parses fields into ctx.form", async () => {
    const res = await client.post(
      "/guard/urlencoded",
      new URLSearchParams({ a: "<b>x</b>", b: "2" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "urlencoded",
      form: { a: "<b>x</b>", b: "2" },
    });
  });

  test("tolerates malformed percent-encoding (no reject path observed)", async () => {
    const res = await client.post("/guard/urlencoded", "a=%ZZ&b=%", {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      guard: "urlencoded",
      form: { a: "%ZZ", b: "%" },
    });
  });

  test("skips parsing for non-form content types", async () => {
    const res = await client.post("/guard/urlencoded", "a=1", {
      headers: { "content-type": "text/plain" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "urlencoded", form: {} });
  });
});

describe("cookies", () => {
  test("rejects a missing required cookie", async () => {
    const res = await client.get("/guard/cookies");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Required cookie is missing.",
    });
  });

  test("accepts any value for the required cookie", async () => {
    const res = await client.get("/guard/cookies", {
      headers: { cookie: "session_id=" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "cookies" });
  });

  test("parses malformed cookie segments with observed semantics", async () => {
    const res = await client.get("/guard/cookies/parse", {
      headers: { cookie: "a=1; malformed; b=two=three; =empty; c=quoted value; d=" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { parsed: Record<string, string> };
    expect(body.parsed).toEqual({
      a: "1",
      malformed: "",
      b: "two=three",
      "": "empty",
      c: "quoted value",
      d: "",
    });
  });
});
