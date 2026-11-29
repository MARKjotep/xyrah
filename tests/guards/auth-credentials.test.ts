/**
 * P2 inventory: `authBearer`, `apiKey`, `auth` (multi-scheme), `authorize`.
 *
 * Observed status contract (rossa@0.1.1):
 * - authBearer: missing/malformed/wrong → 401 `Unauthorized Access`.
 * - apiKey: missing → 401 `Missing api key`; wrong → 401 `Invalid API Key.`.
 * - auth: missing header → 401 `Missing <header> header.`; invalid → 401 `Invalid.`.
 * - authorize: deny → 403 `Forbidden`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { API_KEY, BEARER_TOKEN, apiApp } from "../fixtures/api-app";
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

describe("authBearer", () => {
  test("accepts a matching Bearer token", async () => {
    const res = await client.get("/guard/auth/bearer", {
      headers: { authorization: `Bearer ${BEARER_TOKEN}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "authBearer" });
  });

  test("rejects a missing Authorization header", async () => {
    const res = await client.get("/guard/auth/bearer");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Unauthorized Access" });
  });

  test("rejects a wrong token and a non-Bearer scheme", async () => {
    for (const authorization of ["Bearer wrong", `Basic ${BEARER_TOKEN}`, "Bearer"]) {
      const res = await client.get("/guard/auth/bearer", { headers: { authorization } });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ success: false, error: "Unauthorized Access" });
    }
  });
});

describe("apiKey", () => {
  test("accepts a matching x-api-key", async () => {
    const res = await client.get("/guard/auth/api-key", {
      headers: { "x-api-key": API_KEY },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "apiKey" });
  });

  test("rejects a missing key with its specific message", async () => {
    const res = await client.get("/guard/auth/api-key");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Missing api key" });
  });

  test("rejects a wrong key with its specific message", async () => {
    const res = await client.get("/guard/auth/api-key", {
      headers: { "x-api-key": "nope" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Invalid API Key." });
  });
});

describe("auth (multi-scheme)", () => {
  const valid = { "x-user": "admin", "x-role": "admin" };

  test("accepts when every configured header validates", async () => {
    const res = await client.get("/guard/auth/multi", { headers: valid });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "auth" });
  });

  test("rejects a missing header and names it", async () => {
    const res = await client.get("/guard/auth/multi", {
      headers: { "x-user": "admin" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Missing x-role header.",
    });
  });

  test("rejects an invalid header value", async () => {
    for (const headers of [
      { "x-user": "guest", "x-role": "admin" },
      { "x-user": "admin", "x-role": "guest" },
    ]) {
      const res = await client.get("/guard/auth/multi", { headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ success: false, error: "Invalid." });
    }
  });
});

describe("authorize (role matrix)", () => {
  test("allows an admin token and exposes the role", async () => {
    const res = await client.get("/guard/auth/authorize", {
      headers: { authorization: "Bearer admin-token" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "authorize", role: "admin" });
  });

  test("denies a viewer token with 403", async () => {
    const res = await client.get("/guard/auth/authorize", {
      headers: { authorization: "Bearer viewer-token" },
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ success: false, error: "Forbidden" });
  });

  test("denies an unauthenticated request at the auth guard (401)", async () => {
    const res = await client.get("/guard/auth/authorize");
    expect(res.status).toBe(401);
  });
});
