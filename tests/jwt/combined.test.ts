/**
 * P4 — `jwtAuth` + `jwtRefresh` on one route.
 *
 * Two combined routes are mounted to pin the guard-order semantics:
 *   POST /combined              — `@use(jwtAuth, jwtRefresh)` (auth first)
 *   POST /combined-refresh-first — `@use(jwtRefresh, jwtAuth)` (refresh first)
 *
 * Verified (rossa 0.1.2, B9 fixed):
 * - With valid access + valid refresh, both guards pass; the response is 200,
 *   the old refresh token is consumed, a new pair is returned, and `ctx.jwtData`
 *   holds the *access* token's claims. `jwtRefresh` only fills `ctx.jwtData`
 *   when it is empty and always exposes the refresh claims as
 *   `ctx.data.jwtRefreshData`.
 * - Expired access + valid refresh: both orderings return 401
 *   `Unauthorized Access` **without** consuming the refresh token, so the
 *   client can still rotate through `POST /refresh` (no rotation loss).
 * - Neither ordering returns a rotation payload when the access token is
 *   expired; the rotation endpoint is `POST /refresh`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { JWTAuthService } from "rossa";
import {
  leaseJwtSuiteFile,
  makeJwtApp,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const SECRET = "combined-secret";
const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

let store: SqliteRefreshTokenStore;
let shortService: JWTAuthService<Record<string, unknown>>;
let server: TestServer;
let client: TestClient;

function decodeClaims(token: string): Record<string, unknown> {
  const segment = token.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

async function issuePair(payload: Record<string, unknown> = { sub: "combined-user" }) {
  const res = await client.post("/token", payload);
  expect(res.status).toBe(200);
  return (await res.json()) as { accessToken: string; refreshToken: string };
}

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(async () => {
  store = new SqliteRefreshTokenStore({ label: "combined" });
  await store.initialize();
  const { app, service } = makeJwtApp({ store, secret: SECRET });
  await service.init();
  // Same secret, sub-second lifetime: produces genuinely expired access tokens.
  shortService = new JWTAuthService<Record<string, unknown>>(store, SECRET, { tokenValidity: 0.01 });
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("jwtAuth + jwtRefresh on one route", () => {
  test("valid access + valid refresh succeeds and keeps the access claims", async () => {
    const pair = await issuePair({ sub: "both-valid" });
    const accessClaims = decodeClaims(pair.accessToken);
    const refreshClaims = decodeClaims(pair.refreshToken);

    const res = await client.post("/combined", undefined, {
      headers: {
        authorization: `Bearer ${pair.accessToken}`,
        "x-refresh-token": pair.refreshToken,
      },
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      ok: boolean;
      jwtData: Record<string, unknown>;
      jwtRefreshData: Record<string, unknown>;
      tokens: { accessToken: string; refreshToken: string };
    };
    expect(body.ok).toBe(true);
    expect(body.tokens.accessToken).not.toBe(pair.accessToken);
    expect(body.tokens.refreshToken).not.toBe(pair.refreshToken);

    // B9 regression: jwtRefresh must not clobber jwtAuth's access claims.
    expect(body.jwtData.jti).toBe(accessClaims.jti);
    expect(body.jwtData.exp).toBe(accessClaims.exp);
    // The refresh claims stay available on their own field.
    expect(body.jwtRefreshData.jti).toBe(refreshClaims.jti);

    expect((await store.findRow(pair.refreshToken))?.consumed_at).toEqual(
      expect.any(Number),
    );
    expect((await store.findRow(body.tokens.refreshToken))?.consumed_at).toBeNull();

    // Reusing the access token alone still works; the old refresh token does not.
    const secure = await client.get("/secure", {
      headers: { authorization: `Bearer ${pair.accessToken}` },
    });
    expect(secure.status).toBe(200);
    const reused = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(reused.status).toBe(401);
  });

  test("expired access + valid refresh (auth first) rejects but preserves the refresh token", async () => {
    const pair = await issuePair({ sub: "expired-auth-first" });
    const expiredAccess = shortService.sign({ sub: "expired-auth-first" });
    await sleep(1200);
    expect(shortService.verify(expiredAccess)).toBeNull();

    const res = await client.post("/combined", undefined, {
      headers: {
        authorization: `Bearer ${expiredAccess}`,
        "x-refresh-token": pair.refreshToken,
      },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Unauthorized Access",
    });

    // Auth failed before refresh ran: the refresh token is still usable.
    expect((await store.findRow(pair.refreshToken))?.consumed_at).toBeNull();
    const rotation = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(rotation.status).toBe(200);
    expect((await store.findRow(pair.refreshToken))?.consumed_at).toEqual(
      expect.any(Number),
    );
  });

  test("expired access + valid refresh (refresh first) does not burn the refresh token", async () => {
    const pair = await issuePair({ sub: "expired-refresh-first" });
    const expiredAccess = shortService.sign({ sub: "expired-refresh-first" });
    await sleep(1200);

    const res = await client.post("/combined-refresh-first", undefined, {
      headers: {
        authorization: `Bearer ${expiredAccess}`,
        "x-refresh-token": pair.refreshToken,
      },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Unauthorized Access",
    });

    // B9 regression: jwtRefresh rejects the invalid access token *before*
    // consuming the refresh token, so rotation survives the failed request.
    expect((await store.findRow(pair.refreshToken))?.consumed_at).toBeNull();
    const retry = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(retry.status).toBe(200);
    expect((await store.findRow(pair.refreshToken))?.consumed_at).toEqual(
      expect.any(Number),
    );
  });

  test("valid access + garbage refresh still passes auth then gets 401 from refresh", async () => {
    const pair = await issuePair({ sub: "garbage-refresh" });

    const res = await client.post("/combined", undefined, {
      headers: {
        authorization: `Bearer ${pair.accessToken}`,
        "x-refresh-token": "garbage",
      },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Refresh Token Failed",
      error_code: "invalid",
    });
  });

  test("missing access token fails before any refresh consumption", async () => {
    const pair = await issuePair({ sub: "no-access" });

    const res = await client.post("/combined", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: "Unauthorized Access",
    });
    expect((await store.findRow(pair.refreshToken))?.consumed_at).toBeNull();
  });
});
