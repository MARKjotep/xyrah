/**
 * P4 — `jwtRefresh` guard flow.
 *
 * Runtime facts locked here (rossa 0.1.2):
 * - The guard reads `x-refresh-token` (trimmed), rejects empty/whitespace
 *   values, consumes the token, then stores the replacement pair in
 *   `ctx.data.jwtTokens`; the consumed token's claims land in `ctx.jwtData`
 *   and `ctx.data.jwtRefreshData`.
 * - Old refresh tokens are single-use: a second refresh returns 401
 *   `Refresh Token Failed` with `error_code: "reused"`, and the SQLite row
 *   keeps `consumed_at`.
 * - Every refresh rejection carries `WWW-Authenticate: Bearer` and a
 *   machine-readable `error_code` (`invalid` | `expired` | `reused`).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import {
  leaseJwtSuiteFile,
  makeJwtApp,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";

const SECRET = "refresh-flow-secret";

let store: SqliteRefreshTokenStore;
let server: TestServer;
let client: TestClient;

function decodeClaims(token: string): Record<string, unknown> {
  const segment = token.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

async function issuePair(payload: Record<string, unknown> = { sub: "refresh-user" }) {
  const res = await client.post("/token", payload);
  expect(res.status).toBe(200);
  return (await res.json()) as { accessToken: string; refreshToken: string };
}

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(async () => {
  store = new SqliteRefreshTokenStore({ label: "refresh-flow" });
  await store.initialize();
  const { app, service } = makeJwtApp({ store, secret: SECRET });
  await service.init();
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("jwtRefresh", () => {
  test("consumes the header token and exposes a new pair in the response", async () => {
    const pair = await issuePair({ sub: "rotate-me", role: "admin" });

    const res = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json;charset=utf-8");

    const body = (await res.json()) as {
      ok: boolean;
      jwtData: Record<string, unknown>;
      jwtRefreshData: Record<string, unknown>;
      tokens: { accessToken: string; refreshToken: string };
    };
    expect(body.ok).toBe(true);
    expect(body.jwtData.sub).toBe("rotate-me");
    // Additive 0.1.2 surface: the refresh claims are also exposed separately.
    expect(body.jwtRefreshData.jti).toBe(body.jwtData.jti);
    expect(typeof body.tokens.accessToken).toBe("string");
    expect(typeof body.tokens.refreshToken).toBe("string");
    expect(body.tokens.refreshToken).not.toBe(pair.refreshToken);

    // Old row consumed, new row persisted.
    const oldRow = await store.findRow(pair.refreshToken);
    expect(oldRow?.consumed_at).toEqual(expect.any(Number));
    const newRow = await store.findRow(body.tokens.refreshToken);
    expect(newRow).not.toBeNull();
    expect(newRow?.consumed_at).toBeNull();

    // The replacement access token is usable behind `jwtAuth`.
    const secure = await client.get("/secure", {
      headers: { authorization: `Bearer ${body.tokens.accessToken}` },
    });
    expect(secure.status).toBe(200);
  });

  test("the old refresh token is rejected after rotation", async () => {
    const pair = await issuePair({ sub: "old-token" });

    const first = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(first.status).toBe(200);

    const second = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(second.status).toBe(401);
    expect(second.headers.get("www-authenticate")).toBe("Bearer");
    expect(await second.json()).toEqual({
      success: false,
      error: "Refresh Token Failed",
      error_code: "reused",
    });
  });

  test("missing header is rejected with the default 401 and error_code", async () => {
    const res = await client.post("/refresh");
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(await res.json()).toEqual({
      success: false,
      error: "Refresh Token Failed",
      error_code: "invalid",
    });
  });

  test("garbage and whitespace headers are rejected without consuming rows", async () => {
    const before = (await store.listRows()).length;

    for (const header of ["garbage", "  ", "a b", ". ."]) {
      const res = await client.post("/refresh", undefined, {
        headers: { "x-refresh-token": header },
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
      expect(await res.json()).toEqual({
        success: false,
        error: "Refresh Token Failed",
        error_code: "invalid",
      });
    }

    expect((await store.listRows()).length).toBe(before);
  });

  test("refresh token claims carry refreshValidity, not tokenValidity", async () => {
    const pair = await issuePair({ sub: "claim-window" });
    const claims = decodeClaims(pair.refreshToken);
    expect(claims.sub).toBe("claim-window");
    expect(Number(claims.exp) - Number(claims.iat)).toBe(7 * 24 * 60 * 60);
  });
});
