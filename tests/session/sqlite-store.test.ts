/**
 * P3 — Real persistence proof for the ORM-backed store.
 *
 * - The `sessions` table is created from `Column` definitions via `DbSchema`.
 * - A second store instance (new SQLite connection) on the same file resolves
 *   the session: state lives on disk, not in the process.
 * - A second in-process Rossa server accepts the original cookie after a full
 *   store restart.
 * - The `Map`-backed comparison store loses everything when a new instance is
 *   created — the one place `session-memory.ts` is used.
 * - Write-behind: mutations are only visible in the row after the response
 *   completes.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { MemorySessionAuth } from "../fixtures/session-memory";
import {
  SqliteSessionAuth,
  makeSessionApp,
  sessionsSchema,
  type SessionApp,
} from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let first: SessionApp;
let firstServer: TestServer;
let client: TestClient;
let sid: string;

let firstClosed = false;
let second: SessionApp | undefined;
let secondServer: TestServer | undefined;
let reopened: SqliteSessionAuth | undefined;

async function closeFirst(): Promise<void> {
  if (firstClosed) return;
  firstClosed = true;
  await firstServer.close();
  await first.close();
}

beforeAll(async () => {
  file = sqliteFile("sqlite-store");
  first = makeSessionApp(file.path);
  await first.init();
  firstServer = await startServer(first.app);

  client = makeClient(firstServer.url);
  const login = await client.post("/login", { userId: 88, role: "admin" });
  expect(login.status).toBe(200);
  ({ sid } = (await login.json()) as { sid: string });
});

afterAll(async () => {
  await closeFirst();
  if (secondServer) await secondServer.close();
  if (second) await second.close();
  if (reopened) await reopened.close();
  await file.dispose();
  await sweepTmp();
});

describe("sqlite session store", () => {
  test("table is created from Column definitions", async () => {
    const columns = (await first.auth.repo.inspect.getTableSchema()) as Array<{ name: string }>;
    expect(columns.map((column) => column.name).sort()).toEqual([
      "createdAt",
      "data",
      "expiration",
      "sid",
    ]);

    const sql = sessionsSchema().createSQL();
    expect(sql).toContain(`CREATE TABLE IF NOT EXISTS "sessions"`);
    expect(sql).toContain(`"sid" TEXT PRIMARY KEY NOT NULL`);
    expect(sql).toContain(`"data" TEXT NOT NULL`);
    expect(sql).toContain(`"expiration" INTEGER NOT NULL`);
    expect(sql).toContain(`"createdAt" INTEGER NOT NULL`);
    const columnRefs = sessionsSchema().columns;
    expect(columnRefs.sid).toBe("sid");
    expect(columnRefs.expiration).toBe("expiration");

    // The row is real and JSON-decoded through the store.
    const row = await first.auth.row(sid);
    expect(row).not.toBeNull();
    expect(row!.parsed).toEqual({ userId: 88, role: "admin", loggedIn: true });
    expect(row!.expiration).toBeGreaterThan(Date.now());
    expect(row!.createdAt).toBeLessThanOrEqual(Date.now());
    expect(typeof row!.data).toBe("string");
  });

  test("write-behind: mutation visible in the row only after the response", async () => {
    const res = await client.get("/mutate?key=stored&value=yes");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      rowInsideHandler: { parsed: Record<string, unknown> } | null;
    };
    expect(body.rowInsideHandler!.parsed.stored).toBeUndefined();

    const row = await first.auth.row(sid);
    expect(row!.parsed.stored).toBe("yes");
  });

  test("ServerSide flags: direct .data writes are untracked, property writes mark dirty", async () => {
    const session = first.auth.new({}) as unknown as Record<string, unknown>;
    session.userId = 1;
    expect(session.isModified).toBe(true);

    const headers = new Headers();
    await first.auth.saveSession(session as never, headers);
    const cookie = headers.get("set-cookie")!.split(";")[0]!;

    const [, loaded] = await first.auth.loadHeader(
      new Request("http://127.0.0.1/", { headers: { cookie } }),
    );
    expect(loaded.isModified).toBe(false);

    // The raw data object bypasses the Proxy's set trap.
    (loaded.data as Record<string, unknown>).untracked = "x";
    expect(loaded.isModified).toBe(false);
    expect((loaded.data as Record<string, unknown>).untracked).toBe("x");

    // A direct property write goes through the trap.
    (loaded as unknown as Record<string, unknown>).tracked = "y";
    expect(loaded.isModified).toBe(true);

    // Internal members are write-protected.
    expect(() => {
      (loaded as unknown as Record<string, unknown>).sid = "nope";
    }).toThrow(/Cannot overwrite internal session property/);
  });

  test("a second store instance on the same file resolves the session", async () => {
    reopened = new SqliteSessionAuth(file.path);
    await reopened.init();

    const [cookieSid, session] = await reopened.loadHeader(
      new Request("http://127.0.0.1/me", { headers: { cookie: `session=${sid}` } }),
    );
    expect(cookieSid).toBe(sid);
    expect(session.isFound).toBe(true);
    expect(session.isNew).toBe(false);
    expect(session.data).toMatchObject({ userId: 88, role: "admin", stored: "yes" });

    // And the second connection's row cache is the same durable row.
    const row = await reopened.row(sid);
    expect(row!.parsed.userId).toBe(88);
  });

  test("a second server instance accepts the original cookie after a restart", async () => {
    await closeFirst();

    second = makeSessionApp(file.path);
    await second.init();
    secondServer = await startServer(second.app);

    // Replays the cookie captured before the first store was closed.
    const restarted = makeClient(secondServer.url);
    restarted.cookies.set("session", sid);

    const me = await restarted.get("/me");
    expect(me.status).toBe(200);
    const body = (await me.json()) as { sid: string; data: Record<string, unknown> };
    expect(body.sid).toBe(sid);
    expect(body.data).toMatchObject({ userId: 88, role: "admin", stored: "yes" });
  });

  test("comparison: the Map store does not survive a new instance", async () => {
    // In-memory store behaves correctly inside one instance…
    const memory = new MemorySessionAuth();
    const session = memory.new({}) as unknown as Record<string, unknown>;
    session.userId = 1;
    const headers = new Headers();
    await memory.saveSession(session as never, headers);
    const setCookie = headers.get("set-cookie")!;
    expect(setCookie).toContain("session=");
    expect(memory.entries.size).toBe(1);

    const [sidInMemory, live] = await memory.loadHeader(
      new Request("http://127.0.0.1/", { headers: { cookie: setCookie.split(";")[0]! } }),
    );
    expect(sidInMemory).toBeTruthy();
    expect(live.isFound).toBe(true);
    expect(live.data).toMatchObject({ userId: 1 });

    // …but a new instance is a new empty Map (the SQLite store above did not
    // lose the session when reopened on the same file).
    const restartedMemory = new MemorySessionAuth();
    const [, lost] = await restartedMemory.loadHeader(
      new Request("http://127.0.0.1/", { headers: { cookie: setCookie.split(";")[0]! } }),
    );
    expect(lost.isFound).toBe(false);
    expect(lost.isNew).toBe(true);
    expect(lost.data).toEqual({});
    expect(restartedMemory.entries.size).toBe(0);

    const reopenedRow = await reopened!.row(sid);
    expect(reopenedRow).not.toBeNull();
  });
});
