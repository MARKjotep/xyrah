/**
 * P6 — Method fuzz matrix.
 *
 * Every fixture route × {GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS}. The
 * assertion is intentionally about *known* outcomes, not a fixed contract:
 * Rossa answers unimplemented methods with 404 (not 405), implements OPTIONS on
 * `Methods` with 204 + `Allow`, and guards can turn the same method into 403/415.
 *
 * Acceptance: every cell is in the allowed status set, no cell is 500, and no
 * body contains a stack frame or filesystem path. The matrix is printed for the
 * phase report.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, csrf, ctx, json, route, use, z } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const ALLOWED_STATUS = new Set([200, 204, 302, 400, 403, 404, 405, 413, 415]);

@route("/fuzz/get")
class GetOnlyRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, method: "GET" });
  }
}

@route("/fuzz/all")
class AllMethodsRoute extends Methods {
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

@route("/fuzz/csrf")
@use(csrf())
class CsrfRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, method: "GET" });
  }
  post(c: ctx): Response {
    return c.res.json({ ok: true, method: "POST" });
  }
}

@route("/fuzz/redirect")
class RedirectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.redirect("/fuzz/get");
  }
}

@route("/fuzz/json")
@use(json(z.object({ name: z.string() })))
class JsonRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

@route("/health")
class HealthRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

// Registered last, as in production.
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
  app.register(
    GetOnlyRoute,
    AllMethodsRoute,
    CsrfRoute,
    RedirectRoute,
    JsonRoute,
    HealthRoute,
    AssetsRoute,
  );
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

const PATHS = [
  "/fuzz/get",
  "/fuzz/all",
  "/fuzz/csrf",
  "/fuzz/redirect",
  "/fuzz/json",
  "/app.css",
  "/nope/deep",
  "/health",
];

interface Cell {
  path: string;
  method: string;
  status: number;
}

describe("route × method matrix", () => {
  test("every cell is a known status with no leak", async () => {
    const matrix: Cell[] = [];

    for (const path of PATHS) {
      for (const method of METHODS) {
        const res = await client.request(method, path);
        const body = method === "HEAD" ? "" : await res.text();
        matrix.push({ path, method, status: res.status });

        expect(ALLOWED_STATUS.has(res.status), `${method} ${path} -> ${res.status}`).toBe(true);
        expect(res.status, `${method} ${path} was a 500`).not.toBe(500);
        expect(body).not.toContain(" at ");
        expect(body).not.toContain("/Users/");
        expect(body).not.toContain("node_modules");
        expect(body).not.toContain("Error:");

        if (method === "OPTIONS") {
          expect(res.status).toBe(204);
          expect(res.headers.get("allow") ?? "").toContain("OPTIONS");
        }
      }
    }

    // Print a compact matrix for REPORT-P6.
    const header = ["path", ...METHODS].join("\t");
    const rows = PATHS.map((path) => {
      const statuses = METHODS.map(
        (method) => matrix.find((cell) => cell.path === path && cell.method === method)!.status,
      );
      return [path, ...statuses].join("\t");
    });
    console.log(`\n${header}\n${rows.join("\n")}\n`);
  });

  test("fixed expectations pin the routing semantics", async () => {
    expect((await client.get("/fuzz/get")).status).toBe(200);
    expect((await client.post("/fuzz/get")).status).toBe(404);

    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"] as const) {
      expect((await client.request(method, "/fuzz/all")).status).toBe(200);
    }

    // csrf: GET exempt, POST without a token rejected.
    expect((await client.get("/fuzz/csrf")).status).toBe(200);
    expect((await client.post("/fuzz/csrf")).status).toBe(403);

    // json guard requires application/json.
    expect((await client.post("/fuzz/json")).status).toBe(415);

    // Redirect is a 302 (client uses redirect: "manual").
    expect((await client.get("/fuzz/redirect")).status).toBe(302);

    // Static asset and a deep missing path.
    expect((await client.get("/app.css")).status).toBe(200);
    expect((await client.get("/nope/deep")).status).toBe(404);
  });
});
