/**
 * P3 — Session expiry.
 *
 * `isNotExpired(date)` is a strict `date.getTime() > Date.now()` comparison;
 * the base class checks it against `new Date(expiration)` from `fetchData`.
 *
 * An expired row is treated as a fresh anonymous session (`isNew = true`,
 * `isFound = true`) and the guard's post-handler cleanup deletes the row and
 * expires the cookie.
 *
 * No sub-second assertions: the natural-lifetime case uses a 1.5 s lifetime and
 * a 2 s wait; the boundary case backdates the SQLite row directly.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, SqliteSessionAuth, type SessionApp } from "../fixtures/session-sqlite";

const SESSION_LIFETIME_SECONDS = 1.5;

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;

beforeAll(async () => {
  file = sqliteFile("expiry");
  fixture = makeSessionApp(file.path, {
    SESSION_LIFETIME: SESSION_LIFETIME_SECONDS / 86_400,
  });
  await fixture.init();
  server = await startServer(fixture.app);
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

async function login(userId: number): Promise<{ client: TestClient; sid: string }> {
  const client = makeClient(server.url);
  const res = await client.post("/login", { userId });
  expect(res.status).toBe(200);
  const { sid } = (await res.json()) as { sid: string };
  return { client, sid };
}

describe("session expiry", () => {
  test("isNotExpired boundary is a strict comparison", async () => {
    const now = Date.now();
    expect(fixture.auth.isNotExpired(new Date(now - 60_000))).toBe(false);
    expect(fixture.auth.isNotExpired(new Date(now - 1))).toBe(false);
    expect(fixture.auth.isNotExpired(new Date(now + 60_000))).toBe(true);

    // B7 regression: fractional-day lifetimes keep millisecond precision.
    // rossa@0.1.1 truncated through `Date#setDate` (a 1.5 s lifetime became
    // "now"); 0.1.2 computes `now + SESSION_LIFETIME * 86_400_000`.
    const sessionExpiration = fixture.auth.getSessionExpirationDate.getTime();
    expect(sessionExpiration).toBeGreaterThan(now + 1_000);
    expect(sessionExpiration).toBeLessThan(now + 3_000);
    expect(fixture.auth.isNotExpired(fixture.auth.getSessionExpirationDate)).toBe(true);
    expect(fixture.auth.getCookieExpirationDate.getTime()).toBeGreaterThan(now + 86_000_000);

    // With an integer-day lifetime the getter is meaningfully in the future.
    // A separate file/connection keeps this probe independent of the fixture.
    const dayFile = sqliteFile("expiry-day");
    const dayStore = new SqliteSessionAuth(dayFile.path, { SESSION_LIFETIME: 2 });
    try {
      expect(dayStore.getSessionExpirationDate.getTime()).toBeGreaterThan(now + 86_000_000);
    } finally {
      await dayStore.close();
      await dayFile.dispose();
    }
  });

  test("short SESSION_LIFETIME invalidates the session after expiry", async () => {
    const { client, sid } = await login(31);

    const fresh = await client.get("/me");
    expect(fresh.status).toBe(200);

    const row = await fixture.auth.row(sid);
    expect(row).not.toBeNull();
    const ttl = row!.expiration - Date.now();
    expect(ttl).toBeGreaterThan(500);
    expect(ttl).toBeLessThanOrEqual(SESSION_LIFETIME_SECONDS * 1000);

    await Bun.sleep(SESSION_LIFETIME_SECONDS * 1000 + 500);

    // The first request carrying the expired cookie sees `isFound: true` (the
    // row existed) but `isNew: true` (it is rebuilt as an empty session).
    const debug = await client.get("/debug");
    expect(debug.status).toBe(200);
    const state = (await debug.json()) as {
      isNew: boolean;
      isFound: boolean;
      data: Record<string, unknown>;
    };
    expect(state.isNew).toBe(true);
    expect(state.isFound).toBe(true);
    expect(state.data).toEqual({});

    // That same guard pass deleted the expired row and expired the cookie.
    expect(await fixture.auth.row(sid)).toBeNull();

    const expired = await client.get("/me");
    expect(expired.status).toBe(401);
  }, 10_000);

  test("a backdated row is rejected immediately without sleeping", async () => {
    const { client, sid } = await login(32);
    expect(await fixture.auth.row(sid)).not.toBeNull();

    await fixture.auth.setRowExpiration(sid, Date.now() - 1_000);

    const res = await client.get("/me");
    expect(res.status).toBe(401);
    expect(await fixture.auth.row(sid)).toBeNull();
  });

  test("a future expiration is accepted and row cleanup is not triggered", async () => {
    const { client, sid } = await login(33);
    await fixture.auth.setRowExpiration(sid, Date.now() + 60_000);

    const res = await client.get("/me");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { userId: number } };
    expect(body.data.userId).toBe(33);
    expect(await fixture.auth.row(sid)).not.toBeNull();
  });
});
