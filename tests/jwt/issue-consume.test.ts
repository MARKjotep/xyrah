/**
 * P4 — `issue` persists the refresh token; `consume` is atomic single-use.
 *
 * The canonical store is `SqliteRefreshTokenStore` over Rossa's ORM. Persistence
 * is asserted by reading the `refresh_tokens` row directly, and single-use by
 * racing 12 concurrent `consume` calls against one token.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { JWTAuthService } from "rossa";
import {
  leaseJwtSuiteFile,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";

const SECRET = "issue-consume-secret";
const DAY_MS = 24 * 60 * 60 * 1000;

let store: SqliteRefreshTokenStore;
let service: JWTAuthService<Record<string, unknown>>;

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(async () => {
  store = new SqliteRefreshTokenStore({ label: "issue-consume" });
  await store.initialize();
  service = new JWTAuthService<Record<string, unknown>>(store, SECRET);
  await service.init();
});

afterAll(async () => {
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("issue", () => {
  test("returns an access/refresh pair and persists the refresh row", async () => {
    const before = Date.now();
    const pair = await service.issue({ sub: "user-1", role: "admin" });
    const after = Date.now();

    expect(typeof pair.accessToken).toBe("string");
    expect(typeof pair.refreshToken).toBe("string");
    expect(pair.accessToken).not.toBe(pair.refreshToken);
    expect(service.verify(pair.accessToken)).not.toBeNull();

    const row = await store.findRow(pair.refreshToken);
    expect(row).not.toBeNull();
    if (!row) throw new Error("expected a persisted refresh row");

    expect(row.token).toBe(pair.refreshToken);
    expect(row.consumed_at).toBeNull();
    expect(row.created_at).toBeTruthy();

    const claims = JSON.parse(row.payload) as Record<string, unknown>;
    expect(claims.sub).toBe("user-1");
    expect(claims.role).toBe("admin");
    expect(typeof claims.iat).toBe("number");
    expect(typeof claims.exp).toBe("number");
    expect(typeof claims.jti).toBe("string");

    // refreshValidity defaults to 7 days
    expect(row.expires_at).toBeGreaterThanOrEqual(before + 7 * DAY_MS - 5_000);
    expect(row.expires_at).toBeLessThanOrEqual(after + 7 * DAY_MS + 5_000);
  });
});

describe("consume", () => {
  test("first call returns claims and marks the row consumed; second call returns null", async () => {
    const pair = await service.issue({ sub: "single-use" });

    const first = await service.consume(pair.refreshToken);
    expect(first).not.toBeNull();
    expect(first!.sub).toBe("single-use");
    expect(typeof first!.jti).toBe("string");

    const row = await store.findRow(pair.refreshToken);
    expect(row?.consumed_at).toEqual(expect.any(Number));

    const second = await service.consume(pair.refreshToken);
    expect(second).toBeNull();

    // The store contract itself also reports false on reuse.
    expect(await store.consume(pair.refreshToken)).toBe(false);
  });

  test("concurrent consumes of one token yield exactly one success", async () => {
    const pair = await service.issue({ sub: "race" });

    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => service.consume(pair.refreshToken)),
    );

    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    const winners = results.filter(
      (result) => result.status === "fulfilled" && result.value !== null,
    );
    expect(winners).toHaveLength(1);

    const row = await store.findRow(pair.refreshToken);
    expect(row?.consumed_at).toEqual(expect.any(Number));
    expect(await store.consume(pair.refreshToken)).toBe(false);
  });

  test("unknown and garbage tokens return null without touching rows", async () => {
    const before = (await store.listRows()).length;

    expect(await service.consume("garbage")).toBeNull();
    expect(await service.consume(`${"a".repeat(10)}.${"b".repeat(10)}.${"c".repeat(10)}`)).toBeNull();

    expect((await store.listRows()).length).toBe(before);
  });
});
