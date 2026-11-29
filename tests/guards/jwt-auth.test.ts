/**
 * P2 inventory: `jwtAuth`.
 *
 * Runtime constraint recorded here: `JWTAuthService.sign(payload)` has no
 * per-call lifetime; `JWTConfig.tokenValidity` is service-level **minutes** and
 * only accepts a positive number. `makeToken({ expiresIn })` converts seconds
 * to minutes, so the expiry test uses a 1s token and sleeps past it (a wait,
 * not a sub-second timing assertion).
 *
 * `jwtRefresh` and the sqlite refresh-token store are P4 scope (cross-ref).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { JWT_SECRET, apiApp } from "../fixtures/api-app";
import { makeClient, type TestClient } from "../helpers/client";
import { makeToken, tamperToken } from "../helpers/jwt";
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

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

describe("jwtAuth", () => {
  const valid = makeToken({ sub: "user-1", role: "admin" }, { secret: JWT_SECRET });

  test("accepts a valid access token and exposes ctx.jwtData claims", async () => {
    const res = await client.get("/guard/jwt", { headers: bearer(valid) });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      ok: boolean;
      guard: string;
      claims: Record<string, unknown>;
    };
    expect(body.ok).toBe(true);
    expect(body.guard).toBe("jwtAuth");
    expect(body.claims.sub).toBe("user-1");
    expect(body.claims.role).toBe("admin");
    expect(typeof body.claims.iat).toBe("number");
    expect(typeof body.claims.exp).toBe("number");
    expect(typeof body.claims.jti).toBe("string");
  });

  test("accepts a lowercase bearer scheme (matcher is case-insensitive)", async () => {
    const res = await client.get("/guard/jwt", {
      headers: { authorization: `bearer ${valid}` },
    });
    expect(res.status).toBe(200);
  });

  test("rejects missing, malformed, and non-Bearer authorization headers", async () => {
    const cases: Array<Record<string, string> | undefined> = [
      undefined,
      { authorization: "Bearer" },
      { authorization: "Bearer " },
      { authorization: `Basic ${valid}` },
    ];
    for (const headers of cases) {
      const res = await client.get("/guard/jwt", headers ? { headers } : undefined);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ success: false, error: "Unauthorized Access" });
    }
  });

  test("rejects garbage, a tampered signature, and a wrong-secret token", async () => {
    const wrongSecret = makeToken({ sub: "user-1" }, { secret: "not-the-secret" });
    for (const token of ["not.a.jwt", tamperToken(valid), wrongSecret]) {
      const res = await client.get("/guard/jwt", { headers: bearer(token) });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ success: false, error: "Unauthorized Access" });
    }
  });

  test("rejects an expired access token", async () => {
    const expired = makeToken({ sub: "user-2" }, { secret: JWT_SECRET, expiresIn: 1 });
    const fresh = await client.get("/guard/jwt", { headers: bearer(expired) });
    expect(fresh.status).toBe(200);

    await Bun.sleep(1300);

    const res = await client.get("/guard/jwt", { headers: bearer(expired) });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Unauthorized Access" });
  });
});
