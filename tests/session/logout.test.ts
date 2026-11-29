/**
 * P3 — Logout.
 *
 * Clearing every data key marks the session modified; the guard then sees an
 * empty, previously-persisted session and calls `deleteSession`, which deletes
 * the SQLite row and appends an expired cookie (`Max-Age=0`).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;

beforeAll(async () => {
  file = sqliteFile("logout");
  fixture = makeSessionApp(file.path);
  await fixture.init();
  server = await startServer(fixture.app);
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

describe("logout", () => {
  test("deletes the sqlite row, expires the cookie, and the next request is anonymous", async () => {
    const client = makeClient(server.url);
    const login = await client.post("/login", { userId: 9 });
    const { sid } = (await login.json()) as { sid: string };
    expect(await fixture.auth.row(sid)).not.toBeNull();
    expect(client.cookies.get("session")).toBe(sid);

    const logout = await client.post("/logout", {});
    expect(logout.status).toBe(200);
    const body = (await logout.json()) as { ok: boolean; removed: string[]; sid: string };
    expect(body.ok).toBe(true);
    expect(body.removed.sort()).toEqual(["loggedIn", "role", "userId"]);
    expect(body.sid).toBe(sid);

    const [raw] = logout.setCookies;
    expect(raw).toBeDefined();
    expect(raw).toContain("Max-Age=0");
    expect(raw).toContain("session=");
    // The jar drops the cookie because Max-Age=0.
    expect(client.cookies.has("session")).toBe(false);

    expect(await fixture.auth.row(sid)).toBeNull();

    const me = await client.get("/me");
    expect(me.status).toBe(401);
  });

  test("logout without a session is a no-op without Set-Cookie", async () => {
    const client = makeClient(server.url);
    const logout = await client.post("/logout", {});
    expect(logout.status).toBe(200);
    expect(logout.setCookies).toEqual([]);
    const body = (await logout.json()) as { ok: boolean; removed: string[] };
    expect(body.ok).toBe(true);
    expect(body.removed).toEqual([]);
  });

  test("an invalid cookie does not recreate the row", async () => {
    const client = makeClient(server.url);
    const before = await fixture.auth.countRows();

    // Signature-valid, but the row is gone (as after logout): no Set-Cookie.
    client.cookies.set("session", "forged-but-unsigned");
    const res = await client.get("/debug");
    expect(res.status).toBe(200);
    const state = (await res.json()) as { isNew: boolean; isFound: boolean; length: number };
    expect(state.isNew).toBe(true);
    expect(state.isFound).toBe(false);
    expect(state.length).toBe(0);
    expect(await fixture.auth.countRows()).toBe(before);
  });
});
