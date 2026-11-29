/**
 * P4 — SQLite persistence proof for the canonical refresh-token store.
 *
 * A second store/service instance opening the same file sees refresh tokens
 * written by the first (restart survival), and consumed state survives too.
 * Distinct files never share tokens.
 */

import { afterAll, describe, expect, test } from "bun:test";
import { JWTAuthService } from "rossa";
import {
  leaseJwtSuiteFile,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";
import { sqliteFile, type TempSqliteFile } from "../helpers/db";

const SECRET = "sqlite-store-secret";

const stores: SqliteRefreshTokenStore[] = [];
const files: TempSqliteFile[] = [];
const releaseJwtFiles = leaseJwtSuiteFile();

function open(path: string): SqliteRefreshTokenStore {
  const store = new SqliteRefreshTokenStore({ path });
  stores.push(store);
  return store;
}

afterAll(async () => {
  for (const store of stores.reverse()) {
    try {
      await store.dispose();
    } catch {
      // Already closed stores are fine; the file is removed below.
    }
  }
  for (const file of files) {
    await file.dispose();
  }
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("sqlite refresh-token store", () => {
  test("a second service instance on the same file consumes a token issued by the first", async () => {
    const file = sqliteFile("jwt-restart");
    files.push(file);

    const first = open(file.path);
    await first.initialize();
    const firstService = new JWTAuthService<Record<string, unknown>>(first, SECRET);
    await firstService.init();
    const pair = await firstService.issue({ sub: "restart", role: "admin" });

    expect(await first.findRow(pair.refreshToken)).not.toBeNull();
    await first.dispose(); // close the connection; the file stays

    const second = open(file.path);
    await second.initialize();
    const secondService = new JWTAuthService<Record<string, unknown>>(second, SECRET);
    await secondService.init();

    const claims = await secondService.consume(pair.refreshToken);
    expect(claims).not.toBeNull();
    expect(claims!.sub).toBe("restart");
    expect(claims!.role).toBe("admin");

    const row = await second.findRow(pair.refreshToken);
    expect(row?.consumed_at).toEqual(expect.any(Number));
  });

  test("consumed state survives a store restart", async () => {
    const file = sqliteFile("jwt-consumed-restart");
    files.push(file);

    const first = open(file.path);
    await first.initialize();
    const firstService = new JWTAuthService<Record<string, unknown>>(first, SECRET);
    await firstService.init();
    const pair = await firstService.issue({ sub: "consumed-restart" });

    expect(await firstService.consume(pair.refreshToken)).not.toBeNull();
    await first.dispose();

    const second = open(file.path);
    await second.initialize();
    const secondService = new JWTAuthService<Record<string, unknown>>(second, SECRET);
    await secondService.init();

    expect(await secondService.consume(pair.refreshToken)).toBeNull();
    expect((await second.findRow(pair.refreshToken))?.consumed_at).toEqual(
      expect.any(Number),
    );
  });

  test("distinct database files do not share refresh tokens", async () => {
    const fileA = sqliteFile("jwt-file-a");
    const fileB = sqliteFile("jwt-file-b");
    files.push(fileA, fileB);

    const storeA = open(fileA.path);
    const storeB = open(fileB.path);
    await storeA.initialize();
    await storeB.initialize();

    const serviceA = new JWTAuthService<Record<string, unknown>>(storeA, SECRET);
    const serviceB = new JWTAuthService<Record<string, unknown>>(storeB, SECRET);
    await serviceA.init();
    await serviceB.init();

    const pair = await serviceA.issue({ sub: "file-a" });
    expect(await storeB.findRow(pair.refreshToken)).toBeNull();
    expect(await serviceB.consume(pair.refreshToken)).toBeNull();

    // Still unconsumed in file A.
    expect(await serviceA.consume(pair.refreshToken)).not.toBeNull();
  });
});
