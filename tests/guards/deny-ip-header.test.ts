/**
 * P2 inventory: `deny`, `ipFilter`, `header`.
 *
 * Observed (rossa@0.1.1):
 * - `deny()` without `when` rejects every request (403 default; custom code
 *   and message honoured). With `when`, non-matching requests continue.
 * - `ipFilter` reads `ctx.req.ip` (Bun's `server.requestIP`), **not**
 *   `x-forwarded-for`, whenever the request has a Bun server. In-process tests
 *   see `127.0.0.1` / IPv4. Lists support exact IPs and CIDR (the probe uses
 *   exact loopback addresses).
 * - `header(name)` missing → 401 `Missing required <name> property.`;
 *   `header(rules)` missing → 401, invalid value → 400 with the guard default
 *   `Required headers are missing or invalid.`.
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

describe("deny", () => {
  test("rejects every request with the configured status", async () => {
    const res = await client.get("/guard/deny/always");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      success: false,
      error: "Under maintenance",
    });
  });

  test("denies only matching requests when `when` is set", async () => {
    const allowed = await client.get("/guard/deny/when");
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({
      ok: true,
      guard: "deny",
      conditional: true,
    });

    const denied = await client.get("/guard/deny/when", {
      headers: { "x-maintenance": "1" },
    });
    expect(denied.status).toBe(503);
    expect(await denied.json()).toEqual({
      success: false,
      error: "Maintenance window",
    });
  });
});

describe("ipFilter", () => {
  test("probes the client IP source", async () => {
    const res = await client.get("/guard/ip/echo");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ip: { address: string; family: string } | null;
    };
    expect(body.ip).not.toBeNull();
    expect(body.ip?.address).toBe("127.0.0.1");
    expect(body.ip?.family).toBe("IPv4");
  });

  test("allows an allowlisted loopback address", async () => {
    const res = await client.get("/guard/ip/allow");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, guard: "ipFilter", allowed: true });
  });

  test("denies a blacklisted loopback address", async () => {
    const res = await client.get("/guard/ip/deny");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ success: false, error: "Forbidden" });
  });

  test("denies an address outside the whitelist", async () => {
    const res = await client.get("/guard/ip/allow-mismatch");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ success: false, error: "Forbidden" });
  });
});

describe("header", () => {
  test("requires a named header", async () => {
    const missing = await client.get("/guard/header/required");
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({
      success: false,
      error: "Missing required x-required property.",
    });

    const present = await client.get("/guard/header/required", {
      headers: { "x-required": "any" },
    });
    expect(present.status).toBe(200);
    expect(await present.json()).toEqual({ ok: true, guard: "header", required: true });
  });

  test("validates header values with a rule map", async () => {
    const missing = await client.get("/guard/header/rules");
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({
      success: false,
      error: "Missing required x-mode property.",
    });

    const invalid = await client.get("/guard/header/rules", {
      headers: { "x-mode": "loose" },
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      success: false,
      error: "Required headers are missing or invalid.",
    });

    const valid = await client.get("/guard/header/rules", {
      headers: { "x-mode": "strict" },
    });
    expect(valid.status).toBe(200);
    expect(await valid.json()).toEqual({ ok: true, guard: "header", rules: true });
  });
});
