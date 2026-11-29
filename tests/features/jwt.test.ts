/**
 * Features 13–18 — JWT refresh reasons, `WWW-Authenticate`, combined-route
 * ordering/`jwtRotate`, per-call lifetimes, cleanup hook, and claim-once.
 *
 * Expired tokens are forged with a correct HMAC and a past `exp`, so no test
 * sleeps. Refresh-token rows live in a fresh SQLite file per test.
 */

import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test } from "bun:test";
import { sqliteFile, type TempSqliteFile } from "../helpers/db";
import { makeClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import { JWTAuthService, type JwtRefreshTokenStore } from "rossa";
import { makeJwtFeatureApp, type JwtFeatureApp } from "./ossa-fixture";
import { SqliteRefreshTokenStore } from "./stores";

const SECRET = "features-jwt-secret";

interface RunningJwtApp {
  server: TestServer;
  feature: JwtFeatureApp;
  store: SqliteRefreshTokenStore;
  client: ReturnType<typeof makeClient>;
  file: TempSqliteFile;
}

let running: RunningJwtApp | undefined;

afterEach(async () => {
  if (!running) return;
  const { server, store, file } = running;
  running = undefined;
  await server.close();
  await store.dispose();
  await file.dispose();
});

async function startJwtApp(): Promise<RunningJwtApp> {
  const file = sqliteFile("jwt-feature");
  const store = new SqliteRefreshTokenStore(file.path);
  await store.initialize();
  const feature = makeJwtFeatureApp(store, { secret: SECRET });
  const server = await startServer(feature.app);
  const client = makeClient(server.url);
  running = { server, feature, store, client, file };
  return running;
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface Claims {
  iat: number;
  exp: number;
  jti?: string;
  sub?: string;
}

function decode(token: string): Claims {
  return JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")) as Claims;
}

function forge(secret: string, payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

async function postJson(
  client: ReturnType<typeof makeClient>,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const res = await client.post(path, undefined, { headers });
  return {
    status: res.status,
    body: (await res.json()) as Record<string, unknown>,
    headers: res.headers,
  };
}

describe("machine-readable refresh-token rejection reasons", () => {
  test("missing, unknown, expired and reused tokens are distinguishable", async () => {
    const { client, feature, store } = await startJwtApp();
    const pair = (await feature.service.issue({ sub: "user-1" })) as TokenPair;

    const ok = await postJson(client, "/jwt/refresh", { "x-refresh-token": pair.refreshToken });
    expect(ok.status).toBe(200);

    const reused = await postJson(client, "/jwt/refresh", { "x-refresh-token": pair.refreshToken });
    expect(reused.status).toBe(401);
    expect(reused.body).toEqual({
      success: false,
      error: "Refresh Token Failed",
      error_code: "reused",
    });

    const unknown = await postJson(client, "/jwt/refresh", { "x-refresh-token": "not-a-token" });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error_code).toBe("invalid");

    const expired = forge(SECRET, {
      sub: "old",
      iat: Math.floor(Date.now() / 1000) - 100,
      exp: Math.floor(Date.now() / 1000) - 50,
    });
    await store.save(expired, Date.now() - 1_000);
    const stale = await postJson(client, "/jwt/refresh", { "x-refresh-token": expired });
    expect(stale.status).toBe(401);
    expect(stale.body).toEqual({
      success: false,
      error: "Refresh Token Failed",
      error_code: "expired",
    });

    // The default status/message are unchanged; only `error_code` is additive.
    expect(new Set([reused.body.error_code, unknown.body.error_code, stale.body.error_code])).toEqual(
      new Set(["reused", "invalid", "expired"]),
    );
  });
});

describe("WWW-Authenticate on 401", () => {
  test("jwtAuth and jwtRefresh 401s both carry the Bearer challenge", async () => {
    const { client } = await startJwtApp();

    const authMissing = await client.get("/jwt/secure");
    expect(authMissing.status).toBe(401);
    expect(authMissing.headers.get("www-authenticate")).toBe("Bearer");
    expect(await authMissing.json()).toEqual({
      success: false,
      error: "Unauthorized Access",
    });

    const authBad = await client.get("/jwt/secure", {
      headers: { authorization: "Bearer garbage" },
    });
    expect(authBad.status).toBe(401);
    expect(authBad.headers.get("www-authenticate")).toBe("Bearer");

    const refreshBad = await postJson(client, "/jwt/refresh", { "x-refresh-token": "garbage" });
    expect(refreshBad.status).toBe(401);
    expect(refreshBad.headers.get("www-authenticate")).toBe("Bearer");
  });

  test("jwtRotate 401s carry the Bearer challenge too", async () => {
    const { client } = await startJwtApp();

    const res = await postJson(client, "/jwt/rotate", {
      authorization: "Bearer garbage",
      "x-refresh-token": "garbage",
    });

    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
  });
});

describe("jwtAuth -> jwtRefresh ordering and jwtRotate", () => {
  test("a combined route keeps access claims in ctx.jwtData", async () => {
    const { client, feature } = await startJwtApp();
    const refresh = (await feature.service.issue({ sub: "refresh-claim" })) as TokenPair;
    const access = feature.service.sign({ sub: "access-claim" });

    const res = await postJson(client, "/jwt/combined", {
      authorization: `Bearer ${access}`,
      "x-refresh-token": refresh.refreshToken,
    });

    expect(res.status).toBe(200);
    expect((res.body.jwtData as Record<string, unknown>).sub).toBe("access-claim");
    expect((res.body.refreshData as Record<string, unknown>).sub).toBe("refresh-claim");
    expect(res.body.tokens).toBeDefined();
  });

  test("refresh-first ordering does not burn the token when the access token fails", async () => {
    const { client, feature } = await startJwtApp();
    const pair = (await feature.service.issue({ sub: "kept" })) as TokenPair;

    const failed = await postJson(client, "/jwt/combined-refresh-first", {
      authorization: "Bearer garbage",
      "x-refresh-token": pair.refreshToken,
    });
    expect(failed.status).toBe(401);

    // The same refresh token still works because authentication failed first.
    const retry = await postJson(client, "/jwt/refresh", { "x-refresh-token": pair.refreshToken });
    expect(retry.status).toBe(200);
    expect((retry.body.jwtData as Record<string, unknown>).sub).toBe("kept");
  });

  test("jwtRotate rotates access+refresh without losing either claim", async () => {
    const { client, feature } = await startJwtApp();
    const refresh = (await feature.service.issue({ sub: "refresh-rot" })) as TokenPair;
    const access = feature.service.sign({ sub: "access-rot" });

    const res = await postJson(client, "/jwt/rotate", {
      authorization: `Bearer ${access}`,
      "x-refresh-token": refresh.refreshToken,
    });

    expect(res.status).toBe(200);
    expect((res.body.jwtData as Record<string, unknown>).sub).toBe("access-rot");
    expect((res.body.refreshData as Record<string, unknown>).sub).toBe("refresh-rot");
    const tokens = res.body.tokens as TokenPair;
    expect(tokens.refreshToken).not.toBe(refresh.refreshToken);
    expect(tokens.accessToken).not.toBe(access);

    // The old refresh token was claimed; the replacement is usable once.
    const reusedOld = await postJson(client, "/jwt/refresh", {
      "x-refresh-token": refresh.refreshToken,
    });
    expect(reusedOld.status).toBe(401);
    expect(reusedOld.body.error_code).toBe("reused");

    const replacement = await postJson(client, "/jwt/refresh", {
      "x-refresh-token": tokens.refreshToken,
    });
    expect(replacement.status).toBe(200);
  });

  test("jwtRotate does not consume refresh when access verification fails", async () => {
    const { client, feature } = await startJwtApp();
    const pair = (await feature.service.issue({ sub: "safe" })) as TokenPair;

    const failed = await postJson(client, "/jwt/rotate", {
      authorization: "Bearer garbage",
      "x-refresh-token": pair.refreshToken,
    });
    expect(failed.status).toBe(401);

    const retry = await postJson(client, "/jwt/refresh", { "x-refresh-token": pair.refreshToken });
    expect(retry.status).toBe(200);
  });

  test("jwtRotate without an access token uses the refresh claims", async () => {
    const { client, feature } = await startJwtApp();
    const pair = (await feature.service.issue({ sub: "refresh-only" })) as TokenPair;

    const res = await postJson(client, "/jwt/rotate", {
      "x-refresh-token": pair.refreshToken,
    });

    expect(res.status).toBe(200);
    expect((res.body.jwtData as Record<string, unknown>).sub).toBe("refresh-only");
    expect((res.body.refreshData as Record<string, unknown>).sub).toBe("refresh-only");
  });
});

describe("finer JWT lifetimes / per-call expiry", () => {
  test("sign(payload, seconds) overrides the service default without changing it", async () => {
    const file = sqliteFile("jwt-lifetime");
    const store = new SqliteRefreshTokenStore(file.path);
    await store.initialize();
    const service = new JWTAuthService<Record<string, unknown>>(store, SECRET);
    try {
      const short = decode(service.sign({ sub: "short" }, 1));
      const normal = decode(service.sign({ sub: "normal" }));

      expect(short.exp - short.iat).toBe(1);
      expect(normal.exp - normal.iat).toBe(15 * 60);
      // Calling sign with a per-call lifetime did not mutate the config.
      expect(service.config.tokenValidity).toBe(15);
    } finally {
      await store.dispose();
      await file.dispose();
    }
  });
});

describe("expired refresh-token cleanup contract", () => {
  test("deleteExpired() removes consumed and expired rows and returns a count", async () => {
    const { feature, store } = await startJwtApp();

    const consumed = (await feature.service.issue({ sub: "consumed" })) as TokenPair;
    expect(await feature.service.consume(consumed.refreshToken)).not.toBeNull();

    const expired = forge(SECRET, {
      sub: "expired",
      iat: Math.floor(Date.now() / 1000) - 100,
      exp: Math.floor(Date.now() / 1000) - 50,
    });
    await store.save(expired, Date.now() - 1_000);

    const live = (await feature.service.issue({ sub: "live" })) as TokenPair;

    const deleted = await feature.service.deleteExpired(Date.now());
    expect(deleted).toBe(2);
    expect(await store.countRows()).toBe(1);
    expect(await store.findRow(consumed.refreshToken)).toBeNull();
    expect(await store.findRow(expired)).toBeNull();
    expect(await store.findRow(live.refreshToken)).not.toBeNull();
  });

  test("stores without the optional hook keep working", async () => {
    const rows = new Map<string, number>();
    const bareStore: JwtRefreshTokenStore = {
      async initialize(): Promise<void> {},
      async save(token: string, expiresAt: number): Promise<void> {
        rows.set(token, expiresAt);
      },
      async consume(token: string): Promise<boolean> {
        return rows.delete(token);
      },
    };
    const service = new JWTAuthService<Record<string, unknown>>(bareStore, SECRET);

    expect(await service.deleteExpired()).toBeUndefined();
  });
});

describe("claim-once refresh-token contract", () => {
  test("a retained audit row claims exactly once and reports reuse", async () => {
    const { feature, store } = await startJwtApp();
    const pair = (await feature.service.issue({ sub: "claim-once" })) as TokenPair;

    const first = await feature.service.consumeWithReason(pair.refreshToken);
    expect(first.ok).toBe(true);

    const second = await feature.service.consumeWithReason(pair.refreshToken);
    expect(second).toEqual({ ok: false, reason: "reused" });

    // The row is retained with consumed_at set: audit-trail implementation.
    const row = await store.findRow(pair.refreshToken);
    expect(row).not.toBeNull();
    expect(typeof row!.consumed_at).toBe("number");

    // A deleting store is the other legal claim-once implementation.
    const rows = new Set<string>();
    const deletingStore: JwtRefreshTokenStore = {
      async initialize(): Promise<void> {},
      async save(token: string): Promise<void> {
        rows.add(token);
      },
      async consume(token: string): Promise<boolean> {
        return rows.delete(token);
      },
    };
    const deletingService = new JWTAuthService<Record<string, unknown>>(deletingStore, SECRET);
    await deletingStore.save(pair.refreshToken, Date.now() + 60_000);
    expect(await deletingService.consumeWithReason(pair.refreshToken)).toMatchObject({ ok: true });
    expect(await deletingService.consumeWithReason(pair.refreshToken)).toEqual({
      ok: false,
      reason: "reused",
    });
  });
});
