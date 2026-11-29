/**
 * P2 inventory: `smartCache` and `staticFiles`.
 *
 * Observed (rossa@0.1.1):
 * - smartCache only considers GET, caches status 200 responses keyed by the
 *   full URL (so the fixture's per-server port separates instances), and
 *   bypasses the cache for `authorization`, `cookie`, or `range` requests and
 *   for `cache-control: no-store/no-cache`.
 * - 4xx/5xx responses are never cached; they re-run the handler each time.
 * - Expiry is per-entry (`expires <= now` is dropped on the next request).
 * - The cache store is module-level, not per Rossa instance.
 * - staticFiles compares `prefix` at a path-segment boundary and falls through
 *   outside it, so `/assetsfoo.png` is a normal 404 while the sibling
 *   authenticated route still runs.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BEARER_TOKEN, apiApp } from "../fixtures/api-app";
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

describe("smartCache", () => {
  test("serves a second GET from cache within the TTL", async () => {
    const first = await client.get("/guard/cache");
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { hits: number };

    const second = await client.get("/guard/cache");
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as { hits: number };

    expect(secondBody.hits).toBe(firstBody.hits);
  });

  test("bypasses the cache when a cookie or Authorization header is present", async () => {
    const baseline = (await (await client.get("/guard/cache")).json()) as { hits: number };

    const withCookie = await client.get("/guard/cache", {
      headers: { cookie: "probe=1" },
    });
    const cookieBody = (await withCookie.json()) as { hits: number };
    expect(cookieBody.hits).toBeGreaterThan(baseline.hits);

    const withAuth = await client.get("/guard/cache", {
      headers: { authorization: "Bearer probe" },
    });
    const authBody = (await withAuth.json()) as { hits: number };
    expect(authBody.hits).toBeGreaterThan(cookieBody.hits);

    // The original public URL is still cached and returns the first hit count.
    const cachedAgain = (await (await client.get("/guard/cache")).json()) as { hits: number };
    expect(cachedAgain.hits).toBe(baseline.hits);
  });

  test("never caches 4xx or 5xx responses", async () => {
    for (const code of [404, 500]) {
      const path = `/guard/cache/status?code=${code}`;
      const first = await client.get(path);
      expect(first.status).toBe(code);
      const firstBody = (await first.json()) as { hits: number };

      const second = await client.get(path);
      expect(second.status).toBe(code);
      const secondBody = (await second.json()) as { hits: number };
      expect(secondBody.hits).toBeGreaterThan(firstBody.hits);
    }
  });

  test("expiry restores fresh handler execution", async () => {
    const first = await client.get("/guard/cache/expiry");
    const firstBody = (await first.json()) as { hits: number };
    expect(first.status).toBe(200);

    await Bun.sleep(450);

    const second = await client.get("/guard/cache/expiry");
    const secondBody = (await second.json()) as { hits: number };
    expect(second.status).toBe(200);
    expect(secondBody.hits).toBeGreaterThan(firstBody.hits);
  });
});

describe("staticFiles", () => {
  test("serves a prefixed asset from the client root", async () => {
    const res = await client.get("/assets/index.js");
    expect(res.status).toBe(200);
    expect((res.headers.get("content-type") ?? "").startsWith("text/javascript")).toBe(true);
    const body = await res.text();
    expect(body).toContain("import");
    expect(body.length).toBeGreaterThan(100);
  });

  test("HEAD keeps headers but drops the body", async () => {
    const res = await client.request("HEAD", "/assets/index.js");
    expect(res.status).toBe(200);
    expect((res.headers.get("content-type") ?? "").startsWith("text/javascript")).toBe(true);
    expect(await res.text()).toBe("");
  });

  test("rejects a missing file inside the prefix with 404", async () => {
    const res = await client.get("/assets/definitely-missing.js");
    expect(res.status).toBe(404);
  });

  test("does not match a path that only shares the prefix text", async () => {
    const res = await client.get("/assetsfoo.png");
    expect(res.status).toBe(404);
  });

  test("falls through outside the prefix to the sibling guarded route", async () => {
    const anonymous = await client.get("/guard/static/sibling");
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({
      success: false,
      error: "Unauthorized Access",
    });

    const authorized = await client.get("/guard/static/sibling", {
      headers: { authorization: `Bearer ${BEARER_TOKEN}` },
    });
    expect(authorized.status).toBe(200);
    expect(await authorized.json()).toEqual({
      ok: true,
      guard: "staticFiles",
      sibling: true,
    });
  });
});
