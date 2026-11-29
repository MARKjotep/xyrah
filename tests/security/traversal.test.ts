/**
 * P6 — Path traversal / static-file containment.
 *
 * Fixture mirrors production's asset wiring (`server/index.ts`):
 * - the same four catch-all patterns (`/:file`, `/:dir/:file`, `/:a/:b/:c`,
 *   `/:a/:b/:c/:d`) registered last, each `req.isFile ? res.fileServer() : 404`;
 * - a segment-scoped `staticFiles({ prefix: "/assets", root: "client" })` mount.
 *
 * Verified against rossa@0.1.2:
 * - `StaticFileServer.serve` resolves `resolve(clientRoot, "." + pathname)` and
 *   rejects paths whose relative form escapes the root with **403 Forbidden**.
 *   NUL bytes are **400 Bad Request**, unknown/underscore-prefixed files 404.
 * - URL normalization by `fetch` turns literal `../` into a normal path, so the
 *   encoded variants (`%2e%2e%2f`, `..%2f`) are the real attack shape.
 * - Nothing outside `client/` is ever returned; no traversal probe answers 200.
 */

import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, route, staticFiles } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const CLIENT_ROOT = resolve(import.meta.dir, "../../client");

@route("/health")
class HealthRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

// Registered last, exactly like `server/index.ts`.
@route("/:file")
@route("/:dir/:file")
@route("/:a/:b/:c")
@route("/:a/:b/:c/:d")
class AssetsRoute extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    if (req.isFile) return res.fileServer();
    return res.null(404);
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.use(staticFiles({ prefix: "/assets", root: CLIENT_ROOT }));
  app.register(HealthRoute, AssetsRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

/** Strings that would prove a file outside `client/` was disclosed. */
const LEAK_MARKERS = [
  '"name": "server-client"', // package.json at the repo root
  '"dependencies"',
  '"type": "module"',
  "root:x:0:0", // /etc/passwd
  "SECRET_KEY", // .env
];

function expectNoFileDisclosure(body: string, probe: string): void {
  for (const marker of LEAK_MARKERS) {
    expect(body, `${probe} leaked ${JSON.stringify(marker)}`).not.toContain(marker);
  }
}

describe("static catch-all traversal", () => {
  test("a known inside-client file still serves (control)", async () => {
    const js = await client.get("/index.js");
    expect(js.status).toBe(200);
    expect((js.headers.get("content-type") ?? "")).toContain("javascript");
    expect((await js.text()).length).toBeGreaterThan(100);

    const css = await client.get("/app.css");
    expect(css.status).toBe(200);
    expect((css.headers.get("content-type") ?? "")).toContain("text/css");
    expect(await css.text()).toContain("body{");
  });

  const probes = [
    "../package.json",
    "..%2fpackage.json",
    "%2e%2e%2fpackage.json",
    "..%5cpackage.json",
    "..%5c..%5cpackage.json",
    "....//package.json",
    "%2e%2e%2f%2e%2e%2fpackage.json",
    "%252e%252e%252fpackage.json", // double encoded
    "/etc/passwd",
    "%2fetc/passwd",
    "/etc/passwd.css", // passes isFile, still outside root
    "/file:///etc/passwd",
    "/file:///etc/passwd.css",
    "/index.js%00.png",
    "/%00",
  ];

  for (const probe of probes) {
    test(`rejects ${JSON.stringify(probe)} without disclosure`, async () => {
      const res = await client.get(probe);
      // 403 (root escape), 400 (NUL byte) or 404 (inside-root miss).
      expect([400, 403, 404]).toContain(res.status);
      const body = await res.text();
      expectNoFileDisclosure(body, probe);
      expect(res.headers.get("content-type") ?? "").not.toContain("application/json");
    });
  }

  test("the server keeps serving normally after the traversal sweep", async () => {
    const res = await client.get("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("prefixed staticFiles mount", () => {
  test("serves a known file under the prefix (control)", async () => {
    const res = await client.get("/assets/app.css");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("body{");
  });

  const probes = [
    "/assets/../package.json",
    "/assets/..%2fpackage.json",
    "/assets/%2e%2e%2fpackage.json",
    "/assets/../../package.json",
    "/assets/..%2f..%2fpackage.json",
    "/assets/../../package.json.css",
    "/assets/%252e%252e%252fpackage.json",
    "/assets/..%5cpackage.json",
  ];

  for (const probe of probes) {
    test(`rejects ${JSON.stringify(probe)} without disclosure`, async () => {
      const res = await client.get(probe);
      expect([400, 403, 404]).toContain(res.status);
      expectNoFileDisclosure(await res.text(), probe);
    });
  }

  test("falls through outside the prefix to normal routing", async () => {
    const res = await client.get("/health?still=works");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
