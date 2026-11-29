/**
 * P6 — Error leakage.
 *
 * Documented contract of rossa@0.1.2:
 * - `errorHandler()` catches thrown handler errors and returns **text/plain**
 *   `500 Internal Server Error` (custom `message` replaces the text). No stack,
 *   no error message, no filesystem path.
 * - A throw without `errorHandler` is caught by the framework's outer handler:
 *   `500` with an empty body (no stack trace on the wire).
 * - `json()` malformed-body messages are limited to parser text
 *   (`Invalid JSON syntax: ...`); missing/incorrect content types are `415`.
 *
 * Every response body is scanned for stack frames, absolute paths, internal
 * class names, and source locations.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, contentType, ctx, errorHandler, json, keys, route, use, z } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const SECRET_PATH = "/Users/marky/private/secret-server-file.ts";
const SECRET_MESSAGE = `boom ${SECRET_PATH}:1337 in assertSecret()`;

@route("/leak/handled")
@use(errorHandler())
class HandledThrowRoute extends Methods {
  get(): Response {
    throw new Error(SECRET_MESSAGE);
  }
}

@route("/leak/custom")
@use(errorHandler({ message: "Something went wrong" }))
class CustomHandledThrowRoute extends Methods {
  get(): Response {
    throw new TypeError(SECRET_MESSAGE);
  }
}

@route("/leak/default")
class DefaultThrowRoute extends Methods {
  get(): Response {
    throw new Error(SECRET_MESSAGE);
  }
}

@route("/leak/json")
@use(json(z.object({ name: z.string() })))
class JsonRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, name: (c.body as { name: string }).name });
  }
}

@route("/leak/keys")
@use(keys(["name"]))
class KeysRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

@route("/leak/content-type")
@use(contentType(["application/json"]))
class ContentTypeRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

@route("/leak/missing")
class MissingRoute extends Methods {
  get(): Response {
    return new Response(null, { status: 404 });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(
    HandledThrowRoute,
    CustomHandledThrowRoute,
    DefaultThrowRoute,
    JsonRoute,
    KeysRoute,
    ContentTypeRoute,
    MissingRoute,
  );
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

const FORBIDDEN = [
  "stack",
  "node_modules",
  "/Users/",
  "/private/var",
  "/home/",
  ".ts:",
  ".js:",
  "at <anonymous",
  "at Object",
  "at async",
  "Error:",
  "TypeError",
  "Rossa",
  "RouterManager",
  "Methods",
  "SECRET",
  "assertSecret",
  "secret-server-file",
];

function expectSafe(body: string, context: string): void {
  for (const token of FORBIDDEN) {
    expect(body, `${context} leaked ${JSON.stringify(token)}`).not.toContain(token);
  }
}

describe("thrown errors", () => {
  test("errorHandler returns text/plain 500 without stack or paths", async () => {
    const res = await client.get("/leak/handled");
    expect(res.status).toBe(500);
    expect((res.headers.get("content-type") ?? "").startsWith("text/plain")).toBe(true);
    const body = await res.text();
    expect(body).toBe("Internal Server Error");
    expectSafe(body, "handled throw");
  });

  test("a custom errorHandler message replaces the body", async () => {
    const res = await client.get("/leak/custom");
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toBe("Something went wrong");
    expectSafe(body, "custom handled throw");
  });

  test("an unhandled throw still yields a safe 500 with no stack", async () => {
    const res = await client.get("/leak/default");
    expect(res.status).toBe(500);
    const body = await res.text();
    expectSafe(body, "unhandled throw");
  });
});

describe("malformed bodies and content types", () => {
  test("malformed JSON is a 400 with parser text only", async () => {
    const res = await client.post("/leak/json", '{"name": ', {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(400);
    expect((res.headers.get("content-type") ?? "").startsWith("application/json")).toBe(true);
    const body = await res.json();
    expect(body).toMatchObject({ success: false });
    expectSafe(JSON.stringify(body), "malformed JSON");
  });

  test("an empty JSON body is a 400", async () => {
    const res = await client.post("/leak/json", "", {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(400);
    expectSafe(await res.text(), "empty JSON");
  });

  test("a missing content type on json() is a 415", async () => {
    const res = await client.request("POST", "/leak/json", {
      body: JSON.stringify({ name: "ok" }),
    });
    expect(res.status).toBe(415);
    const body = await res.text();
    expect(body).toContain("Content-Type must be application/json");
    expectSafe(body, "json missing content-type");
  });

  test("keys() with malformed JSON names only the missing field", async () => {
    const res = await client.post("/leak/keys", "{oops", {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Missing required fields: name");
    expectSafe(JSON.stringify(body), "keys malformed JSON");
  });

  test("contentType() rejects a missing header with 415", async () => {
    const res = await client.request("POST", "/leak/content-type", {
      body: "{}",
    });
    expect(res.status).toBe(415);
    expectSafe(await res.text(), "contentType missing");
  });
});

describe("resilience", () => {
  test("the server keeps serving and normal 404s stay empty", async () => {
    const missing = await client.get("/leak/missing");
    expect(missing.status).toBe(404);
    expectSafe(await missing.text(), "404");

    const again = await client.get("/leak/handled");
    expect(again.status).toBe(500);
    expectSafe(await again.text(), "second throw");
  });
});
