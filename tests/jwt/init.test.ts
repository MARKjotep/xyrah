/**
 * P4 — `JWTAuthService.init()` over the SQLite store.
 *
 * Verified (rossa 0.1.1): `init()` awaits `store.initialize?.()`; the ORM's
 * `create()` emits `CREATE TABLE IF NOT EXISTS`, so re-init is idempotent.
 * A bad database path surfaces as a rejected `initialize()`.
 *
 * This file is also the only place the Map-backed comparison store is used: to
 * show the two stores share JWT/guard semantics but no persistence.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { JWTAuthService } from "rossa";
import { MemoryRefreshTokenStore } from "../fixtures/jwt-store-memory";
import {
  leaseJwtSuiteFile,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";

const SECRET = "init-secret";

let store: SqliteRefreshTokenStore;

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(() => {
  store = new SqliteRefreshTokenStore({ label: "init" });
});

afterAll(async () => {
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("init", () => {
  test("creates the refresh_tokens table on first initialize", async () => {
    expect(await store.repository.inspect.listTables()).toEqual([]);

    await store.initialize();
    expect(await store.repository.inspect.listTables()).toContain("refresh_tokens");

    const stats = await store.repository.inspect.getTableStats();
    expect(stats.rowCount).toBe(0);
  });

  test("is idempotent across repeated initialize calls", async () => {
    await store.initialize();
    await store.initialize();
    await store.initialize();

    const tables = await store.repository.inspect.listTables();
    expect(tables.filter((table) => table === "refresh_tokens")).toHaveLength(1);

    // Data survives re-init.
    const service = new JWTAuthService<Record<string, unknown>>(store, SECRET);
    await service.init();
    await service.init();
    const pair = await service.issue({ sub: "idempotent" });
    expect(await store.findRow(pair.refreshToken)).not.toBeNull();
  });

  test("a bad database path surfaces as a rejected initialize", async () => {
    const missingDir = `/definitely-not-there-${Date.now()}`;
    const badStore = new SqliteRefreshTokenStore({
      path: `${missingDir}/refresh.sqlite`,
    });

    await expect(badStore.initialize()).rejects.toThrow(/unable to open database file/i);

    try {
      await badStore.dispose();
    } catch {
      // Closing a database that never opened may throw; not the subject here.
    }
  });

  test("memory and sqlite stores share service semantics but no persistence", async () => {
    await store.initialize();
    const sqliteService = new JWTAuthService<Record<string, unknown>>(store, SECRET);
    await sqliteService.init();

    const memory = new MemoryRefreshTokenStore();
    const memoryService = new JWTAuthService<Record<string, unknown>>(memory, SECRET);
    await memoryService.init();
    expect(memory.initializeCalls).toBe(1);

    // Both services sign verifiable access tokens with the same secret.
    const sqlitePair = await sqliteService.issue({ sub: "sqlite-only" });
    const memoryPair = await memoryService.issue({ sub: "memory-only" });

    expect(sqliteService.verify(sqlitePair.accessToken)?.sub).toBe("sqlite-only");
    expect(memoryService.verify(memoryPair.accessToken)?.sub).toBe("memory-only");

    // Persistence is isolated: the memory store never sees sqlite tokens.
    expect(await memory.consume(sqlitePair.refreshToken)).toBe(false);
    expect(await store.findRow(memoryPair.refreshToken)).toBeNull();

    // Each store enforces single-use independently.
    expect(await memoryService.consume(memoryPair.refreshToken)).not.toBeNull();
    expect(await memoryService.consume(memoryPair.refreshToken)).toBeNull();

    expect(await sqliteService.consume(sqlitePair.refreshToken)).not.toBeNull();
    expect(await sqliteService.consume(sqlitePair.refreshToken)).toBeNull();
  });
});
