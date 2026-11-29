/**
 * P6 / rossa 0.1.3 — Oversized bodies, cookies, and URLs.
 *
 * Where the limits live (verified against rossa@0.1.3 + Bun 1.4):
 * - `json()` guard: 1 MiB default (`DEFAULT_MAX_SIZE`), checked from
 *   `content-length` and again after decoding → **413** with a safe JSON body.
 * - `urlencoded()` / `multipart()`: the same 1 MiB default and the same `413`
 *   shape (0.1.3, `rossa-bug.md` B3 fixed). `{ maxSize }` overrides the cap in
 *   either direction; the declared `Content-Length` is checked first, then the
 *   bytes actually received.
 * - Bun's HTTP parser caps the combined request line + header block at about
 *   16 KiB. An 8 KiB URL is accepted; 16 KiB URL or cookie answers **431**.
 * - Every case leaves the server able to answer a normal request afterwards.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, json, multipart, route, urlencoded, use, z } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const MIB = 1024 * 1024;

@route("/json")
@use(json(z.object({ name: z.string() })))
class JsonRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, length: (c.body as { name: string }).name.length });
  }
}

@route("/form")
@use(urlencoded())
class FormRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/form/small")
@use(urlencoded({ maxSize: 64 }))
class SmallFormRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/upload")
@use(multipart())
class UploadRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/ok")
class OkRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(JsonRoute, FormRoute, SmallFormRoute, UploadRoute, OkRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

async function assertStillServing(): Promise<void> {
  const res = await client.get("/ok");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
}

describe("oversized request bodies", () => {
  test("a 5 MiB JSON body is rejected with 413, not a crash", async () => {
    const body = JSON.stringify({ name: "x".repeat(5 * MIB) });
    const res = await client.post("/json", body, {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 1024 KB",
    });
    await assertStillServing();
  });

  test("a body just over the 1 MiB guard cap is rejected", async () => {
    const body = JSON.stringify({ name: "x".repeat(MIB) });
    expect(Buffer.byteLength(body)).toBeGreaterThan(MIB);
    const res = await client.post("/json", body, {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(413);
    await assertStillServing();
  });

  test("a 2 MiB urlencoded form is rejected with 413 and the json() shape", async () => {
    const form = new URLSearchParams();
    form.set("note", "y".repeat(2 * MIB));
    const res = await client.post("/form", form, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 1024 KB",
    });
    await assertStillServing();
  });

  test("urlencoded({ maxSize }) overrides the default cap", async () => {
    const allowed = new URLSearchParams();
    allowed.set("a", "1");
    const ok = await client.post("/form/small", allowed, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, fields: 1 });

    const form = new URLSearchParams();
    form.set("note", "y".repeat(1024));
    const rejected = await client.post("/form/small", form, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(rejected.status).toBe(413);
    expect(await rejected.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 0.0625 KB",
    });
    await assertStillServing();
  });

  test("a 2 MiB multipart form is rejected with 413 and the json() shape", async () => {
    const form = new FormData();
    form.set("note", "z".repeat(2 * MIB));
    const res = await client.post("/upload", form);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 1024 KB",
    });
    await assertStillServing();
  });
});

describe("oversized cookie and URL", () => {
  test("an 8 KiB cookie is accepted", async () => {
    const res = await client.get("/ok", {
      headers: { cookie: `big=${"a".repeat(8 * 1024)}` },
    });
    expect(res.status).toBe(200);
  });

  test("a 16 KiB cookie is rejected by Bun with 431", async () => {
    const res = await client.get("/ok", {
      headers: { cookie: `big=${"a".repeat(16 * 1024)}` },
    });
    expect(res.status).toBe(431);
    await assertStillServing();
  });

  test("an 8 KiB URL is accepted", async () => {
    const res = await client.get(`/ok?q=${"a".repeat(8 * 1024)}`);
    expect(res.status).toBe(200);
  });

  test("a 16 KiB URL is rejected by Bun with 431", async () => {
    const res = await client.get(`/ok?q=${"a".repeat(16 * 1024)}`);
    expect(res.status).toBe(431);
    await assertStillServing();
  });

  test("a 64 KiB URL is rejected without a 500", async () => {
    const res = await client.get(`/ok?q=${"a".repeat(64 * 1024)}`);
    expect(res.status).toBe(431);
    const body = await res.text();
    expect(body).not.toContain("at ");
    await assertStillServing();
  });
});
