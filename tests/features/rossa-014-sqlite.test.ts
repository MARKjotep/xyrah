/**
 * Probe for the SQLite helpers added in rossa 0.1.4:
 * `createSqliteDatabase`, `configureSqlite`, `sqliteIntegrityCheck`, and
 * `sqliteWalCheckpoint`.
 *
 * Every database lives in a disposable temp directory (never `./data`), is
 * closed in `afterAll`, and the temp tree is removed so the probe can run
 * repeatedly. Assertions pin effective settings, PRAGMA readback, integrity,
 * and WAL checkpoint reporting.
 *
 * Probe originated in testsv2/ (2026-11-23 review); moved to tests/features on completion.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  configureSqlite,
  createSqliteDatabase,
  sqliteIntegrityCheck,
  sqliteWalCheckpoint,
} from "rossa";

const tempDir = mkdtempSync(join(tmpdir(), "rossa-sqlite-helpers-"));
const dbPath = join(tempDir, "nested", "probe.sqlite");

let conn!: Awaited<ReturnType<typeof createSqliteDatabase>>;

async function pragma(name: string): Promise<Record<string, unknown>> {
  const rows = (await conn.db.unsafe(`PRAGMA ${name}`)) as Array<
    Record<string, unknown>
  >;
  const row = rows[0];
  if (!row) throw new Error(`PRAGMA ${name} returned no rows`);
  return row;
}

beforeAll(async () => {
  conn = await createSqliteDatabase(dbPath);
});

afterAll(async () => {
  await conn?.close();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("rossa 0.1.4 SQLite helpers", () => {
  test("createSqliteDatabase creates the parent directory and reports effective settings", () => {
    expect(conn.filename).toBe(resolve(dbPath));
    expect(existsSync(dbPath)).toBe(true);

    expect(conn.info.journalMode).toBe("wal");
    expect(conn.info.synchronous).toBe(1); // NORMAL
    expect(conn.info.busyTimeoutMs).toBe(5000);
    expect(conn.info.foreignKeys).toBe(true);
    expect(conn.info.cacheSizeKiB).toBe(-32000);
    expect(conn.info.pageSize).toBeGreaterThan(0);
    expect(conn.info.pageCount).toBeGreaterThanOrEqual(0);
  });

  test("the reported settings match the live PRAGMA values", async () => {
    expect(String((await pragma("journal_mode")).journal_mode).toLowerCase()).toBe(
      conn.info.journalMode,
    );
    expect(Number((await pragma("synchronous")).synchronous)).toBe(
      conn.info.synchronous,
    );
    expect(Number((await pragma("foreign_keys")).foreign_keys)).toBe(1);
    expect(Number((await pragma("busy_timeout")).timeout)).toBe(
      conn.info.busyTimeoutMs,
    );
    expect(Number((await pragma("cache_size")).cache_size)).toBe(
      conn.info.cacheSizeKiB,
    );
  });

  test("configureSqlite applies and reports overrides without dropping WAL", async () => {
    const info = await configureSqlite(conn.db, {
      synchronous: "OFF",
      foreignKeys: false,
      busyTimeoutMs: 1234,
    });

    expect(info.journalMode).toBe("wal");
    expect(info.synchronous).toBe(0); // OFF
    expect(info.foreignKeys).toBe(false);
    expect(info.busyTimeoutMs).toBe(1234);
    expect(Number((await pragma("synchronous")).synchronous)).toBe(0);
    expect(Number((await pragma("foreign_keys")).foreign_keys)).toBe(0);

    // Restore the documented defaults so later probes see a normal connection.
    const restored = await configureSqlite(conn.db);
    expect(restored.synchronous).toBe(1);
    expect(restored.foreignKeys).toBe(true);
    expect(restored.busyTimeoutMs).toBe(5000);
  });

  test("sqliteIntegrityCheck reports a healthy database after a write", async () => {
    await conn.db.unsafe(
      "CREATE TABLE probe (id INTEGER PRIMARY KEY, value TEXT NOT NULL)",
    );
    await conn.db.unsafe("INSERT INTO probe (value) VALUES ('hello')");

    const result = await sqliteIntegrityCheck(conn.db);
    expect(result.ok).toBe(true);
    expect(result.messages).toEqual(["ok"]);
  });

  test("sqliteWalCheckpoint flushes the WAL and reports frame counters", async () => {
    const passive = await sqliteWalCheckpoint(conn.db);
    expect(passive.busy).toBe(0);
    expect(Number.isInteger(passive.log)).toBe(true);
    expect(Number.isInteger(passive.checkpointed)).toBe(true);
    expect(passive.checkpointed).toBeGreaterThanOrEqual(0);
    expect(passive.checkpointed).toBeLessThanOrEqual(passive.log);

    const truncated = await sqliteWalCheckpoint(conn.db, "TRUNCATE");
    expect(truncated.busy).toBe(0);
    expect(truncated.log).toBeGreaterThanOrEqual(0);
    expect(truncated.checkpointed).toBeGreaterThanOrEqual(0);
  });
});
